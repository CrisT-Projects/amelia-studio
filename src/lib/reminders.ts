import {
  createClient as createSupabaseClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { sendAppointmentReminderEmail } from "@/lib/email";
import { sendPushToUser } from "@/lib/push";
import { formatDateSpanish, formatTime12h } from "@/lib/availability";
import { getServerNotificationEmail } from "@/lib/queries";
import { DEFAULT_SITE_SETTINGS } from "@/lib/themes";
import type { Appointment, AppointmentAddon, SiteSettings } from "@/lib/types";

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
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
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
