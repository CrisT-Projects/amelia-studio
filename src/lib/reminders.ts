import {
  createClient as createSupabaseClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import {
  sendAppointmentReminderEmail,
  sendPromotionalAnnouncementEmail,
} from "@/lib/email";
import { sendPushToClients, sendPushToUser } from "@/lib/push";
import { formatDateSpanish, formatTime12h } from "@/lib/availability";
import { getServerNotificationEmail } from "@/lib/queries";
import { getDbSchema } from "@/lib/supabase/schema";
import { DEFAULT_SITE_SETTINGS, formatCurrency } from "@/lib/themes";
import type {
  Announcement,
  Appointment,
  AppointmentAddon,
  Promotion,
  SiteSettings,
} from "@/lib/types";

export interface DispatchRemindersResult {
  checked: number;
  sent: number;
  failed: number;
  skippedReason?: string;
}

/**
 * Claims all due upcoming appointments via Postgres atomic RPC (`claim_due_reminders`)
 * and dispatches reminder emails to clients. Idempotent: each appointment is marked
 * with `reminder_sent_at` inside the DB claim query so duplicates are impossible.
 */
export async function dispatchDueReminders(params?: {
  secret?: string;
  authenticatedSupabase?: SupabaseClient;
}): Promise<DispatchRemindersResult> {
  const supabase =
    params?.authenticatedSupabase ??
    createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { db: { schema: getDbSchema() } }
    );

  const [settingsRes, studioNotificationEmail] = await Promise.all([
    supabase
      .from("public_site_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle(),
    getServerNotificationEmail(supabase),
  ]);

  const settings = {
    ...DEFAULT_SITE_SETTINGS,
    ...((settingsRes.data as Partial<SiteSettings> | null) ?? {}),
    notification_email: studioNotificationEmail,
  };

  if (!settings.reminder_enabled) {
    return { checked: 0, sent: 0, failed: 0, skippedReason: "reminders_disabled" };
  }

  const secret = params?.secret ?? process.env.REMINDER_RPC_SECRET ?? null;

  const { data: claimed, error } = await supabase.rpc("claim_due_reminders", {
    p_secret: secret,
  });

  if (error) {
    console.error("[AMELIA Reminders] Error claiming due reminders:", error);
    throw new Error(error.message);
  }

  const dueAppointments = (Array.isArray(claimed) ? claimed : []) as Appointment[];

  if (dueAppointments.length === 0) {
    return { checked: 0, sent: 0, failed: 0 };
  }

  let sent = 0;
  let failed = 0;

  for (const appt of dueAppointments) {
    const [res] = await Promise.all([
      sendAppointmentReminderEmail({
        id: appt.id,
        brandName: settings.brand_name,
        clientName: appt.client_name,
        clientEmail: appt.client_email,
        appointmentDate: appt.appointment_date,
        startTime: appt.start_time,
        endTime: appt.end_time,
        mainServiceName: appt.main_service_name,
        mainServicePrice: Number(appt.main_service_price),
        mainServiceDuration: appt.main_service_duration,
        addons: Array.isArray(appt.addons)
          ? (appt.addons as AppointmentAddon[])
          : [],
        totalDurationMinutes: appt.total_duration_minutes,
        totalPrice: Number(appt.total_price),
        currencyCode: settings.currency_code,
        currencyLocale: settings.currency_locale,
        notes: appt.notes,
        studioReplyTo: settings.notification_email,
        timezone: settings.studio_timezone || "America/Bogota",
        hoursBefore: settings.reminder_hours_before,
      }),
      sendPushToUser(
        { userId: appt.client_id, email: appt.client_email },
        {
          title: `⏰ Recordatorio · ${settings.brand_name}`,
          body: `Tu cita de ${appt.main_service_name} es el ${formatDateSpanish(
            appt.appointment_date
          )} a las ${formatTime12h(appt.start_time)}. ¡Te esperamos!`,
          url: "/reservar?tab=history",
          tag: `reminder-${appt.id}`,
        },
        supabase
      ),
    ]);

    if (res.sent) {
      sent += 1;
    } else {
      failed += 1;
    }
  }

  return { checked: dueAppointments.length, sent, failed };
}

export interface DispatchScheduledAnnouncementsResult {
  checked: number;
  sentAnnouncements: number;
  emailsSent: number;
  emailsFailed: number;
}

/**
 * Atomically claims due scheduled announcements (`status = 'scheduled'` and
 * `scheduled_for <= now()`) and dispatches email + Web Push to their target audience.
 */
export async function dispatchDueScheduledAnnouncements(params?: {
  secret?: string;
  authenticatedSupabase?: SupabaseClient;
}): Promise<DispatchScheduledAnnouncementsResult> {
  const supabase =
    params?.authenticatedSupabase ??
    createSupabaseClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      { db: { schema: getDbSchema() } }
    );

  const secret = params?.secret ?? process.env.REMINDER_RPC_SECRET ?? null;

  const { data: claimed, error: claimErr } = await supabase.rpc(
    "claim_due_scheduled_announcements",
    { p_secret: secret }
  );

  if (claimErr) {
    // Gracefully skip if migration 0017 has not been executed yet
    if (
      claimErr.message.includes("claim_due_scheduled_announcements") ||
      claimErr.code === "42883"
    ) {
      return {
        checked: 0,
        sentAnnouncements: 0,
        emailsSent: 0,
        emailsFailed: 0,
      };
    }
    console.error(
      "[AMELIA Scheduled Announcements] Error claiming due announcements:",
      claimErr
    );
    throw new Error(claimErr.message);
  }

  const dueAnnouncements = (
    Array.isArray(claimed) ? claimed : []
  ) as Announcement[];

  if (dueAnnouncements.length === 0) {
    return {
      checked: 0,
      sentAnnouncements: 0,
      emailsSent: 0,
      emailsFailed: 0,
    };
  }

  const [settingsRes, studioNotificationEmail] = await Promise.all([
    supabase
      .from("public_site_settings")
      .select("*")
      .eq("id", 1)
      .maybeSingle(),
    getServerNotificationEmail(supabase),
  ]);

  const settings = {
    ...DEFAULT_SITE_SETTINGS,
    ...((settingsRes.data as Partial<SiteSettings> | null) ?? {}),
    notification_email: studioNotificationEmail,
  };

  let sentAnnouncements = 0;
  let emailsSent = 0;
  let emailsFailed = 0;

  for (const ann of dueAnnouncements) {
    const { data: recipientsData, error: recErr } = await supabase.rpc(
      "get_scheduled_announcement_recipients",
      {
        p_secret: secret,
        p_target_audience: ann.target_audience,
      }
    );

    if (recErr) {
      console.error(
        `[AMELIA Scheduled Announcements] Recipient fetch error for ${ann.id}:`,
        recErr
      );
      continue;
    }

    const recipients = (
      Array.isArray(recipientsData) ? recipientsData : []
    ) as { id: string; email: string; full_name: string }[];

    let promoPayload: {
      code: string;
      title: string;
      discountLabel: string;
      validUntil?: string | null;
    } | null = null;

    const kind = ann.announcement_kind ?? "promo";
    const isLegalNotice = kind === "legal";
    const isInfoNotice = kind === "info";

    if (ann.promo_id && kind === "promo") {
      const { data: promoData } = await supabase
        .from("promotions")
        .select("*")
        .eq("id", ann.promo_id)
        .maybeSingle();

      if (promoData) {
        const p = promoData as Promotion;
        promoPayload = {
          code: p.code,
          title: p.title,
          discountLabel:
            p.discount_type === "percentage"
              ? `${Number(p.discount_value)}% de descuento`
              : `${formatCurrency(
                  Number(p.discount_value),
                  settings.currency_code,
                  settings.currency_locale
                )} de descuento`,
          validUntil: p.valid_until,
        };
      }
    }

    const currentMonth = new Date().getMonth() + 1;

    const [stats] = await Promise.all([
      sendPromotionalAnnouncementEmail({
        brandName: settings.brand_name,
        studioReplyTo: settings.notification_email,
        title: ann.title,
        message: ann.message,
        badgeLabel: isLegalNotice
          ? "Aviso Importante · Privacidad"
          : isInfoNotice
          ? "Comunicado"
          : "Promoción Especial",
        ctaLabel: isLegalNotice
          ? "Leer Política de Privacidad"
          : isInfoNotice
          ? "Agendar mi cita"
          : "Agendar mi cita ahora",
        ctaPath: isLegalNotice ? "/privacidad" : "/reservar",
        promo: kind === "promo" ? promoPayload : null,
        recipients: recipients.map((r) => ({
          email: r.email,
          full_name: r.full_name || "Clienta",
        })),
      }),
      sendPushToClients(
        {
          title: ann.title,
          body:
            kind === "promo" && promoPayload
              ? `${ann.message} · Código: ${promoPayload.code} (${promoPayload.discountLabel})`
              : ann.message,
          url: isLegalNotice ? "/privacidad" : "/reservar?tab=history",
          tag: `announcement-${ann.id}`,
        },
        {
          birthdayMonth:
            ann.target_audience === "birthday_month" ? currentMonth : null,
          supabase,
        }
      ),
    ]);

    await supabase.rpc("update_scheduled_announcement_count", {
      p_secret: secret,
      p_announcement_id: ann.id,
      p_sent_count: stats.sent,
    });

    sentAnnouncements += 1;
    emailsSent += stats.sent;
    emailsFailed += stats.failed;
  }

  return {
    checked: dueAnnouncements.length,
    sentAnnouncements,
    emailsSent,
    emailsFailed,
  };
}
