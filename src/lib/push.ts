import { sendNotification, setVapidDetails } from "web-push";
import {
  createClient as createSupabaseClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { getDbSchema } from "@/lib/supabase/schema";

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

interface StoredPushSubscription {
  id: string;
  user_id: string;
  role: "admin" | "client";
  endpoint: string;
  p256dh: string;
  auth: string;
}

let vapidConfigured = false;

function ensureVapidConfigured(): boolean {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject =
    process.env.VAPID_SUBJECT?.trim() ||
    "mailto:notificaciones@amelia-studio-nine.vercel.app";

  if (!publicKey || !privateKey) {
    return false;
  }

  if (!vapidConfigured) {
    setVapidDetails(subject, publicKey, privateKey);
    vapidConfigured = true;
  }

  return true;
}

function getDispatchSupabase(override?: SupabaseClient): SupabaseClient {
  if (override) return override;
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { db: { schema: getDbSchema() } }
  );
}

async function dispatchToSubscriptions(
  subscriptions: StoredPushSubscription[],
  payload: PushPayload,
  supabase: SupabaseClient
): Promise<{ sent: number; failed: number; total: number }> {
  if (!subscriptions.length || !ensureVapidConfigured()) {
    return { sent: 0, failed: 0, total: subscriptions.length };
  }

  const serialized = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/",
    tag: payload.tag || `amelia-${Date.now()}`,
  });

  const staleEndpoints: string[] = [];
  let sent = 0;
  let failed = 0;

  await Promise.all(
    subscriptions.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          serialized,
          { TTL: 60 * 60 * 12 }
        );
        sent += 1;
      } catch (err: unknown) {
        failed += 1;
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          staleEndpoints.push(sub.endpoint);
        } else {
          console.error("[AMELIA Push] Error sending notification:", err);
        }
      }
    })
  );

  if (staleEndpoints.length > 0) {
    try {
      await supabase.rpc("delete_stale_push_subscriptions", {
        p_secret: process.env.REMINDER_RPC_SECRET ?? null,
        p_endpoints: staleEndpoints,
      });
    } catch (err) {
      console.error("[AMELIA Push] Error pruning stale subscriptions:", err);
    }
  }

  return { sent, failed, total: subscriptions.length };
}

async function querySubscriptions(
  params: {
    targetRole?: "admin" | "client" | null;
    userId?: string | null;
    userEmail?: string | null;
    birthdayMonth?: number | null;
  },
  supabaseOverride?: SupabaseClient
): Promise<{ subs: StoredPushSubscription[]; supabase: SupabaseClient }> {
  const supabase = getDispatchSupabase(supabaseOverride);

  try {
    const { data, error } = await supabase.rpc(
      "get_push_subscriptions_for_dispatch",
      {
        p_secret: process.env.REMINDER_RPC_SECRET ?? null,
        p_target_role: params.targetRole ?? null,
        p_user_id: params.userId ?? null,
        p_user_email: params.userEmail ?? null,
        p_birthday_month: params.birthdayMonth ?? null,
      }
    );

    if (error) {
      console.error("[AMELIA Push] Error fetching subscriptions:", error.message);
      return { subs: [], supabase };
    }

    return {
      subs: (Array.isArray(data) ? data : []) as StoredPushSubscription[],
      supabase,
    };
  } catch (err) {
    console.error("[AMELIA Push] Unexpected error fetching subscriptions:", err);
    return { subs: [], supabase };
  }
}

export async function sendPushToAdmins(
  payload: PushPayload,
  supabaseOverride?: SupabaseClient
) {
  if (!ensureVapidConfigured()) return { sent: 0, failed: 0, total: 0 };
  const { subs, supabase } = await querySubscriptions(
    { targetRole: "admin" },
    supabaseOverride
  );
  return dispatchToSubscriptions(
    subs,
    { ...payload, url: payload.url || "/admin" },
    supabase
  );
}

export async function sendPushToUser(
  target: { userId?: string | null; email?: string | null },
  payload: PushPayload,
  supabaseOverride?: SupabaseClient
) {
  if (!ensureVapidConfigured()) return { sent: 0, failed: 0, total: 0 };
  if (!target.userId && !target.email) return { sent: 0, failed: 0, total: 0 };

  // Prefer matching by userId when provided; fall back to email if no userId subs found
  if (target.userId) {
    const { subs, supabase } = await querySubscriptions(
      { userId: target.userId },
      supabaseOverride
    );
    if (subs.length > 0) {
      return dispatchToSubscriptions(
        subs,
        { ...payload, url: payload.url || "/reservar?tab=history" },
        supabase
      );
    }
  }

  if (target.email) {
    const { subs, supabase } = await querySubscriptions(
      { targetRole: "client", userEmail: target.email },
      supabaseOverride
    );
    if (subs.length > 0) {
      return dispatchToSubscriptions(
        subs,
        { ...payload, url: payload.url || "/reservar?tab=history" },
        supabase
      );
    }
  }

  return { sent: 0, failed: 0, total: 0 };
}

export async function sendPushToClients(
  payload: PushPayload,
  opts?: { birthdayMonth?: number | null; supabase?: SupabaseClient }
) {
  if (!ensureVapidConfigured()) return { sent: 0, failed: 0, total: 0 };
  const { subs, supabase } = await querySubscriptions(
    {
      targetRole: "client",
      birthdayMonth: opts?.birthdayMonth ?? null,
    },
    opts?.supabase
  );
  return dispatchToSubscriptions(
    subs,
    { ...payload, url: payload.url || "/reservar" },
    supabase
  );
}
