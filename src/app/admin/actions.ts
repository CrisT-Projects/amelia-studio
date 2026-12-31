"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getAdminSiteSettings,
  getCurrentUserAndProfile,
} from "@/lib/queries";
import { isSafeLogoUrl } from "@/lib/validation";
import {
  sanitizeThemeStudioConfig,
  themeStudioPayloadSchema,
  type ThemeStudioConfig,
} from "@/lib/theme-studio";
import {
  loyaltyConfigSchema,
  resolveLoyaltyConfig,
  type LoyaltyConfig,
} from "@/lib/loyalty";
import { addDaysToISO } from "@/lib/availability";
import {
  formatDateSpanish,
  formatTime12h,
  minutesToTime,
  timeToMinutes,
} from "@/lib/availability";
import { formatCurrency } from "@/lib/themes";
import { formatMainServicesSummary } from "@/lib/service-sort";
import {
  invalidateSmtpConfigCache,
  sendAdminBookingCancelledEmail,
  sendBlockedScheduleBroadcastEmail,
  sendClientBookingCancelledEmail,
  sendClientBookingConfirmedEmail,
  sendClientBookingPendingEmail,
  sendClientBookingUpdatedByAdminEmail,
  sendInventoryLowStockEmail,
  sendPromotionalAnnouncementEmail,
  sendTestNotificationEmail,
  type BroadcastEmailResult,
} from "@/lib/email";
import { encryptSmtpPassword } from "@/lib/smtp-crypto";
import { sendPushToAdmins, sendPushToClients, sendPushToUser } from "@/lib/push";
import {
  dispatchDueReminders,
  type DispatchRemindersResult,
} from "@/lib/reminders";
import type {
  Announcement,
  Appointment,
  AppointmentAddon,
  AppointmentStatus,
  BlockedDate,
  BorderRadiusStyle,
  ClientDirectoryEntry,
  CustomThemePreset,
  DiscountType,
  FontPairingId,
  GlobalAgendaStats,
  InventoryItem,
  InventoryMovement,
  InventoryMovementType,
  InventoryTrackingMode,
  Promotion,
  SeasonalIntensity,
  SeasonalThemeId,
  Service,
  ServiceCategory,
  ServiceSortMode,
  SiteSettings,
  ThemePresetId,
  VisitAnalyticsSummary,
} from "@/lib/types";

async function requireAdmin() {
  const { user, profile } = await getCurrentUserAndProfile();
  if (!user || !profile || profile.role !== "admin") {
    throw new Error("Acceso denegado: se requiere rol de administrador.");
  }
  return { user, profile };
}

export async function getAppointmentsByDateAction(
  date: string
): Promise<{ ok: true; appointments: Appointment[] } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const query = supabase
      .from("appointments")
      .select("*")
      .order("appointment_date", { ascending: true })
      .order("start_time", { ascending: true });

    const { data, error } =
      date === "ALL_UPCOMING"
        ? await query.gte("appointment_date", new Date().toISOString().slice(0, 10))
        : await query.eq("appointment_date", date);

    if (error) {
      return { ok: false, error: error.message };
    }

    return { ok: true, appointments: (data ?? []) as Appointment[] };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error cargando citas.",
    };
  }
}

export async function getAppointmentsInRangeAction(
  startDate: string,
  endDate: string
): Promise<{ ok: true; appointments: Appointment[] } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("appointments")
      .select("*")
      .gte("appointment_date", startDate)
      .lte("appointment_date", endDate)
      .order("appointment_date", { ascending: true })
      .order("start_time", { ascending: true });

    if (error) {
      return { ok: false, error: error.message };
    }

    return { ok: true, appointments: (data ?? []) as Appointment[] };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error cargando calendario.",
    };
  }
}

export async function getGlobalAgendaStatsAction(): Promise<
  { ok: true; stats: GlobalAgendaStats } | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("appointments")
      .select("status, total_price");

    if (error) {
      return { ok: false, error: error.message };
    }

    const rows = (data ?? []) as {
      status: AppointmentStatus;
      total_price: number;
    }[];

    let total = 0;
    let pending = 0;
    let confirmed = 0;
    let completed = 0;
    let completedRevenue = 0;

    for (const row of rows) {
      total += 1;
      if (row.status === "pending") pending += 1;
      else if (row.status === "confirmed") confirmed += 1;
      else if (row.status === "completed") {
        completed += 1;
        completedRevenue += Number(row.total_price) || 0;
      }
    }

    return {
      ok: true,
      stats: { total, pending, confirmed, completed, completedRevenue },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error cargando resumen global.",
    };
  }
}

export async function getAppointmentsByStatusAction(
  status: "all" | AppointmentStatus
): Promise<
  { ok: true; appointments: Appointment[] } | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    let query = supabase
      .from("appointments")
      .select("*")
      .order("appointment_date", { ascending: false })
      .order("start_time", { ascending: true })
      .limit(300);

    if (status !== "all") {
      query = query.eq("status", status);
    }

    const { data, error } = await query;
    if (error) {
      return { ok: false, error: error.message };
    }

    return { ok: true, appointments: (data ?? []) as Appointment[] };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error filtrando citas.",
    };
  }
}

export async function updateAppointmentStatusAction(
  appointmentId: string,
  status: AppointmentStatus
): Promise<{ ok: true; appointment: Appointment } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const { data: existing } = await supabase
      .from("appointments")
      .select("status")
      .eq("id", appointmentId)
      .maybeSingle();

    // Enforce business state rules:
    // 1. Pending cannot jump directly to completed
    if (existing?.status === "pending" && status === "completed") {
      return {
        ok: false,
        error: "Debes confirmar la cita antes de marcarla como completada.",
      };
    }

    // 2. Cancelled cannot be confirmed or completed (must reschedule)
    if (
      existing?.status === "cancelled" &&
      (status === "confirmed" || status === "completed")
    ) {
      return {
        ok: false,
        error:
          "Una cita cancelada no se puede confirmar ni completar. Usa la opción Reagendar.",
      };
    }

    const { data, error } = await supabase
      .from("appointments")
      .update({ status })
      .eq("id", appointmentId)
      .select("*")
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: error?.message || "No se pudo actualizar el estado de la cita.",
      };
    }

    const updated = data as Appointment;

    if (
      (status === "confirmed" && existing?.status !== "confirmed") ||
      (status === "cancelled" && existing?.status !== "cancelled")
    ) {
      const settings = await getAdminSiteSettings();
      const baseDetails = {
        id: updated.id,
        brandName: settings.brand_name,
        clientName: updated.client_name,
        clientEmail: updated.client_email,
        appointmentDate: updated.appointment_date,
        startTime: updated.start_time,
        endTime: updated.end_time,
        mainServiceName: updated.main_service_name,
        mainServicePrice: Number(updated.main_service_price),
        mainServiceDuration: updated.main_service_duration,
        addons: Array.isArray(updated.addons)
          ? (updated.addons as AppointmentAddon[])
          : [],
        totalDurationMinutes: updated.total_duration_minutes,
        totalPrice: Number(updated.total_price),
        currencyCode: settings.currency_code,
        currencyLocale: settings.currency_locale,
        notes: updated.notes,
        timezone: settings.studio_timezone || "America/Bogota",
        studioReplyTo: settings.notification_email,
      };

      if (status === "confirmed") {
        await Promise.all([
          sendClientBookingConfirmedEmail(baseDetails),
          sendPushToUser(
            { userId: updated.client_id, email: updated.client_email },
            {
              title: `✅ ¡Cita confirmada! · ${settings.brand_name}`,
              body: `Tu cita de ${updated.main_service_name} quedó confirmada para el ${formatDateSpanish(
                updated.appointment_date
              )} a las ${formatTime12h(updated.start_time)}.`,
              url: "/reservar?tab=history",
              tag: `confirmed-${updated.id}`,
            },
            supabase
          ),
        ]);
      } else if (status === "cancelled") {
        const cancelPayload = {
          ...baseDetails,
          toEmail: settings.notification_email,
          cancelledBy: "admin" as const,
        };
        await Promise.all([
          sendClientBookingCancelledEmail(cancelPayload),
          sendAdminBookingCancelledEmail(cancelPayload),
          sendPushToUser(
            { userId: updated.client_id, email: updated.client_email },
            {
              title: `Cita cancelada · ${settings.brand_name}`,
              body: `Tu cita del ${formatDateSpanish(
                updated.appointment_date
              )} (${formatTime12h(updated.start_time)}) fue cancelada. Puedes reagendar cuando desees.`,
              url: "/reservar?tab=history",
              tag: `cancelled-${updated.id}`,
            },
            supabase
          ),
        ]);
      }
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true, appointment: updated };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error actualizando cita.",
    };
  }
}

export async function deleteCancelledAppointmentAction(
  appointmentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const { data: existing, error: fetchError } = await supabase
      .from("appointments")
      .select("id, status")
      .eq("id", appointmentId)
      .maybeSingle();

    if (fetchError || !existing) {
      return { ok: false, error: "No se encontró la cita seleccionada." };
    }

    if (existing.status !== "cancelled") {
      return {
        ok: false,
        error: "Solo se pueden eliminar citas que estén en estado cancelado.",
      };
    }

    const { error } = await supabase
      .from("appointments")
      .delete()
      .eq("id", appointmentId);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error eliminando la cita.",
    };
  }
}

export interface AdminBookAppointmentInput {
  clientId?: string | null;
  clientName: string;
  clientEmail: string;
  mainServiceId?: string;
  mainServices?: { id: string; quantity: number }[];
  addons: { id: string; quantity: number }[];
  appointmentDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM or HH:MM:SS
  status?: "confirmed" | "pending";
  notes?: string;
}

/**
 * Allows the administrator to book or reschedule an appointment at ANY time,
 * completely bypassing the client minimum/maximum advance notice restrictions.
 */
export async function adminBookOrRescheduleAppointmentAction(
  input: AdminBookAppointmentInput
): Promise<{ ok: true; appointment: Appointment } | { ok: false; error: string }> {
  try {
    const [{ profile: adminProfile }, settings] = await Promise.all([
      requireAdmin(),
      getAdminSiteSettings(),
    ]);

    const supabase = await createClient();

    const cleanName = input.clientName.trim();
    const cleanEmail = input.clientEmail.trim().toLowerCase();
    if (!cleanName) {
      return { ok: false, error: "Ingresa el nombre de la clienta." };
    }

    // Resolve client_id: use provided clientId, match existing profile by email, or fall back to admin's profile
    let resolvedClientId = input.clientId || null;
    if (!resolvedClientId && cleanEmail) {
      const { data: matchedProfile } = await supabase
        .from("profiles")
        .select("id")
        .ilike("email", cleanEmail)
        .maybeSingle();
      if (matchedProfile?.id) {
        resolvedClientId = matchedProfile.id;
      }
    }
    if (!resolvedClientId) {
      resolvedClientId = adminProfile.id;
    }

    const requestedMain =
      Array.isArray(input.mainServices) && input.mainServices.length > 0
        ? input.mainServices.filter((m) => m.quantity > 0)
        : input.mainServiceId
        ? [{ id: input.mainServiceId, quantity: 1 }]
        : [];

    if (requestedMain.length === 0) {
      return { ok: false, error: "Selecciona al menos un servicio principal." };
    }

    const requestedIds = Array.from(
      new Set([
        ...requestedMain.map((m) => m.id),
        ...input.addons.filter((a) => a.quantity > 0).map((a) => a.id),
      ])
    );

    const { data: servicesData, error: servicesError } = await supabase
      .from("services")
      .select("*")
      .in("id", requestedIds);

    if (servicesError || !servicesData) {
      return { ok: false, error: "No se pudieron cargar los servicios." };
    }

    const servicesMap = new Map<string, Service>(
      (servicesData as Service[]).map((s) => [s.id, s])
    );

    const resolvedMainServices: AppointmentAddon[] = [];
    let mainDuration = 0;
    let mainPrice = 0;

    for (const reqMain of requestedMain) {
      const svc = servicesMap.get(reqMain.id);
      if (!svc || svc.category !== "main") continue;
      const qty = Math.min(10, Math.max(1, Math.floor(reqMain.quantity)));
      resolvedMainServices.push({
        id: svc.id,
        name: svc.name,
        quantity: qty,
        unit_price: Number(svc.price),
        unit_duration: svc.duration_minutes,
      });
      mainDuration += svc.duration_minutes * qty;
      mainPrice += Number(svc.price) * qty;
    }

    if (resolvedMainServices.length === 0) {
      return { ok: false, error: "Selecciona un servicio principal válido." };
    }

    const resolvedAddons: AppointmentAddon[] = [];
    let addonsDuration = 0;
    let addonsPrice = 0;

    for (const reqAddon of input.addons) {
      if (reqAddon.quantity <= 0) continue;
      const svc = servicesMap.get(reqAddon.id);
      if (!svc || svc.category !== "addon") continue;
      const qty = Math.min(20, Math.max(1, Math.floor(reqAddon.quantity)));
      resolvedAddons.push({
        id: svc.id,
        name: svc.name,
        quantity: qty,
        unit_price: Number(svc.price),
        unit_duration: svc.duration_minutes,
      });
      addonsDuration += svc.duration_minutes * qty;
      addonsPrice += Number(svc.price) * qty;
    }

    const totalDurationMinutes = mainDuration + addonsDuration;
    const totalPrice = mainPrice + addonsPrice;
    const summaryMainName = formatMainServicesSummary(resolvedMainServices);
    const startMin = timeToMinutes(input.startTime);
    const endMin = startMin + totalDurationMinutes;

    const normalizedStart = minutesToTime(startMin);
    const normalizedEnd = minutesToTime(endMin);
    const bookingStatus = input.status === "pending" ? "pending" : "confirmed";

    const { data: inserted, error: insertError } = await supabase
      .from("appointments")
      .insert({
        client_id: resolvedClientId,
        client_name: cleanName,
        client_email: cleanEmail || adminProfile.email,
        main_service_id: resolvedMainServices[0].id,
        main_service_name: summaryMainName,
        main_service_price: mainPrice,
        main_service_duration: mainDuration,
        selected_services: resolvedMainServices,
        addons: resolvedAddons,
        appointment_date: input.appointmentDate,
        start_time: normalizedStart,
        end_time: normalizedEnd,
        total_duration_minutes: totalDurationMinutes,
        total_price: totalPrice,
        status: bookingStatus,
        notes: (input.notes ?? "").trim().slice(0, 500),
      })
      .select("*")
      .single();

    if (insertError || !inserted) {
      return {
        ok: false,
        error:
          insertError?.message ||
          "No se pudo agendar en ese horario. Verifica que no choque con otra cita o bloqueo.",
      };
    }

    const appt = inserted as Appointment;

    // Notify client if a valid client email was provided
    if (cleanEmail) {
      const details = {
        id: appt.id,
        brandName: settings.brand_name,
        clientName: cleanName,
        clientEmail: cleanEmail,
        appointmentDate: appt.appointment_date,
        startTime: appt.start_time,
        endTime: appt.end_time,
        mainServiceName: appt.main_service_name,
        mainServicePrice: Number(appt.main_service_price),
        mainServiceDuration: appt.main_service_duration,
        addons: resolvedAddons,
        totalDurationMinutes,
        totalPrice,
        currencyCode: settings.currency_code,
        currencyLocale: settings.currency_locale,
        notes: appt.notes,
        timezone: settings.studio_timezone || "America/Bogota",
        studioReplyTo: settings.notification_email,
      };

      if (bookingStatus === "confirmed") {
        await Promise.all([
          sendClientBookingConfirmedEmail(details),
          sendPushToUser(
            { userId: appt.client_id, email: cleanEmail },
            {
              title: `📅 Cita confirmada · ${settings.brand_name}`,
              body: `Tienes una cita confirmada de ${appt.main_service_name} el ${formatDateSpanish(
                appt.appointment_date
              )} a las ${formatTime12h(appt.start_time)}.`,
              url: "/reservar?tab=history",
              tag: `admin-booked-${appt.id}`,
            },
            supabase
          ),
        ]);
      } else {
        await Promise.all([
          sendClientBookingPendingEmail(details),
          sendPushToUser(
            { userId: appt.client_id, email: cleanEmail },
            {
              title: `📅 Nueva cita agendada · ${settings.brand_name}`,
              body: `Se registró tu cita de ${appt.main_service_name} para el ${formatDateSpanish(
                appt.appointment_date
              )} a las ${formatTime12h(appt.start_time)}.`,
              url: "/reservar?tab=history",
              tag: `admin-booked-${appt.id}`,
            },
            supabase
          ),
        ]);
      }
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true, appointment: appt };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Error agendando la cita.",
    };
  }
}

export interface AdminModifyAppointmentInput {
  appointmentId: string;
  clientName: string;
  clientEmail: string;
  mainServices: { id: string; quantity: number }[];
  addons: { id: string; quantity: number }[];
  appointmentDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM or HH:MM:SS
  status?: AppointmentStatus;
  notes?: string;
  notifyClient?: boolean;
}

const STATUS_LABELS_ES: Record<AppointmentStatus, string> = {
  pending: "Pendiente por confirmar",
  confirmed: "Confirmada",
  completed: "Completada",
  cancelled: "Cancelada",
};

/**
 * Allows the administrator to modify ANY existing appointment in ANY status
 * (pending, confirmed, completed, cancelled) — updating services, addons,
 * date, time, notes, and optionally status, with optional client notification.
 */
export async function adminModifyAppointmentAction(
  input: AdminModifyAppointmentInput
): Promise<
  { ok: true; appointment: Appointment } | { ok: false; error: string }
> {
  try {
    const [{ profile: adminProfile }, settings] = await Promise.all([
      requireAdmin(),
      getAdminSiteSettings(),
    ]);
    const supabase = await createClient();

    const { data: existingData, error: existingErr } = await supabase
      .from("appointments")
      .select("*")
      .eq("id", input.appointmentId)
      .maybeSingle();

    if (existingErr || !existingData) {
      return { ok: false, error: "No se encontró la cita seleccionada." };
    }

    const existing = existingData as Appointment;

    const cleanName = input.clientName.trim();
    const cleanEmail = input.clientEmail.trim().toLowerCase();
    if (!cleanName) {
      return { ok: false, error: "Ingresa el nombre de la clienta." };
    }

    const requestedMain = Array.isArray(input.mainServices)
      ? input.mainServices.filter((m) => m.quantity > 0)
      : [];
    if (requestedMain.length === 0) {
      return { ok: false, error: "Selecciona al menos un servicio principal." };
    }

    const requestedIds = Array.from(
      new Set([
        ...requestedMain.map((m) => m.id),
        ...(input.addons ?? []).filter((a) => a.quantity > 0).map((a) => a.id),
      ])
    );

    const { data: servicesData, error: servicesError } = await supabase
      .from("services")
      .select("*")
      .in("id", requestedIds);

    if (servicesError || !servicesData) {
      return { ok: false, error: "No se pudieron cargar los servicios." };
    }

    const servicesMap = new Map<string, Service>(
      (servicesData as Service[]).map((s) => [s.id, s])
    );

    const resolvedMainServices: AppointmentAddon[] = [];
    let mainDuration = 0;
    let mainPrice = 0;

    for (const reqMain of requestedMain) {
      const svc = servicesMap.get(reqMain.id);
      if (!svc || svc.category !== "main") continue;
      const qty = Math.min(10, Math.max(1, Math.floor(reqMain.quantity)));
      resolvedMainServices.push({
        id: svc.id,
        name: svc.name,
        quantity: qty,
        unit_price: Number(svc.price),
        unit_duration: svc.duration_minutes,
      });
      mainDuration += svc.duration_minutes * qty;
      mainPrice += Number(svc.price) * qty;
    }

    if (resolvedMainServices.length === 0) {
      return { ok: false, error: "Selecciona un servicio principal válido." };
    }

    const resolvedAddons: AppointmentAddon[] = [];
    let addonsDuration = 0;
    let addonsPrice = 0;

    for (const reqAddon of input.addons ?? []) {
      if (reqAddon.quantity <= 0) continue;
      const svc = servicesMap.get(reqAddon.id);
      if (!svc || svc.category !== "addon") continue;
      const qty = Math.min(20, Math.max(1, Math.floor(reqAddon.quantity)));
      resolvedAddons.push({
        id: svc.id,
        name: svc.name,
        quantity: qty,
        unit_price: Number(svc.price),
        unit_duration: svc.duration_minutes,
      });
      addonsDuration += svc.duration_minutes * qty;
      addonsPrice += Number(svc.price) * qty;
    }

    const totalDurationMinutes = mainDuration + addonsDuration;
    const subtotalPrice = mainPrice + addonsPrice;
    const existingDiscount = Math.max(0, Number(existing.discount_amount) || 0);
    const appliedDiscount = Math.min(existingDiscount, subtotalPrice);
    const totalPrice = Math.max(0, subtotalPrice - appliedDiscount);

    const summaryMainName = formatMainServicesSummary(resolvedMainServices);
    const startMin = timeToMinutes(input.startTime);
    const endMin = startMin + totalDurationMinutes;
    const normalizedStart = minutesToTime(startMin);
    const normalizedEnd = minutesToTime(endMin);

    const targetStatus: AppointmentStatus =
      input.status === "pending" ||
      input.status === "confirmed" ||
      input.status === "completed" ||
      input.status === "cancelled"
        ? input.status
        : existing.status;

    // Resolve client_id if email changed to another registered client
    let resolvedClientId = existing.client_id;
    if (cleanEmail && cleanEmail !== (existing.client_email || "").toLowerCase()) {
      const { data: matchedProfile } = await supabase
        .from("profiles")
        .select("id")
        .ilike("email", cleanEmail)
        .maybeSingle();
      if (matchedProfile?.id) {
        resolvedClientId = matchedProfile.id;
      }
    }

    const baseUpdatePayload = {
      client_id: resolvedClientId,
      client_name: cleanName,
      client_email: cleanEmail || existing.client_email || adminProfile.email,
      main_service_id: resolvedMainServices[0].id,
      main_service_name: summaryMainName,
      main_service_price: mainPrice,
      main_service_duration: mainDuration,
      selected_services: resolvedMainServices,
      addons: resolvedAddons,
      appointment_date: input.appointmentDate,
      start_time: normalizedStart,
      end_time: normalizedEnd,
      total_duration_minutes: totalDurationMinutes,
      total_price: totalPrice,
      discount_amount: appliedDiscount,
      notes: (input.notes ?? "").trim().slice(0, 500),
    };

    // Handle DB trigger guarded transitions smoothly for admin:
    // - cancelled -> confirmed/completed: validate slot via pending first, then apply targetStatus
    // - pending -> completed: move to confirmed first, then completed
    const needsTwoStepTransition =
      (existing.status === "cancelled" &&
        (targetStatus === "confirmed" || targetStatus === "completed")) ||
      (existing.status === "pending" && targetStatus === "completed");

    let updatedRow: Appointment | null = null;

    if (needsTwoStepTransition) {
      const intermediateStatus: AppointmentStatus =
        existing.status === "cancelled" ? "pending" : "confirmed";

      const { error: step1Err } = await supabase
        .from("appointments")
        .update({ ...baseUpdatePayload, status: intermediateStatus })
        .eq("id", existing.id);

      if (step1Err) {
        return {
          ok: false,
          error:
            step1Err.message ||
            "No se pudo guardar el nuevo horario. Verifica que esté disponible.",
        };
      }

      if (existing.status === "cancelled" && targetStatus === "completed") {
        const { error: step1bErr } = await supabase
          .from("appointments")
          .update({ status: "confirmed" })
          .eq("id", existing.id);
        if (step1bErr) {
          return { ok: false, error: step1bErr.message };
        }
      }

      const { data: finalData, error: step2Err } = await supabase
        .from("appointments")
        .update({ status: targetStatus })
        .eq("id", existing.id)
        .select("*")
        .single();

      if (step2Err || !finalData) {
        return {
          ok: false,
          error:
            step2Err?.message ||
            "No se pudo actualizar el estado final de la cita.",
        };
      }
      updatedRow = finalData as Appointment;
    } else {
      const { data, error: updateErr } = await supabase
        .from("appointments")
        .update({ ...baseUpdatePayload, status: targetStatus })
        .eq("id", existing.id)
        .select("*")
        .single();

      if (updateErr || !data) {
        return {
          ok: false,
          error:
            updateErr?.message ||
            "No se pudo modificar la cita. Verifica que el horario esté disponible.",
        };
      }
      updatedRow = data as Appointment;
    }

    const shouldNotify =
      Boolean(input.notifyClient) &&
      Boolean(cleanEmail) &&
      cleanEmail !== adminProfile.email.toLowerCase();

    if (shouldNotify && updatedRow) {
      const details = {
        id: updatedRow.id,
        brandName: settings.brand_name,
        clientName: updatedRow.client_name,
        clientEmail: cleanEmail,
        appointmentDate: updatedRow.appointment_date,
        startTime: updatedRow.start_time,
        endTime: updatedRow.end_time,
        mainServiceName: updatedRow.main_service_name,
        mainServicePrice: Number(updatedRow.main_service_price),
        mainServiceDuration: updatedRow.main_service_duration,
        addons: resolvedAddons,
        totalDurationMinutes,
        totalPrice,
        currencyCode: settings.currency_code,
        currencyLocale: settings.currency_locale,
        notes: updatedRow.notes,
        timezone: settings.studio_timezone || "America/Bogota",
        studioReplyTo: settings.notification_email,
        statusLabel: STATUS_LABELS_ES[updatedRow.status],
      };

      await Promise.all([
        sendClientBookingUpdatedByAdminEmail(details),
        sendPushToUser(
          { userId: updatedRow.client_id, email: cleanEmail },
          {
            title: `✏️ Cita actualizada · ${settings.brand_name}`,
            body: `Tu cita de ${updatedRow.main_service_name} quedó para el ${formatDateSpanish(
              updatedRow.appointment_date
            )} a las ${formatTime12h(updatedRow.start_time)} (${
              STATUS_LABELS_ES[updatedRow.status]
            }).`,
            url: "/reservar?tab=history",
            tag: `admin-modified-${updatedRow.id}`,
          },
          supabase
        ),
      ]);
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true, appointment: updatedRow };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Error modificando la cita.",
    };
  }
}

export interface UpsertServiceInput {
  id?: string;
  name: string;
  description: string;
  category: ServiceCategory;
  duration_minutes: number;
  price: number;
  allow_quantity: boolean;
  is_active: boolean;
  sort_order?: number;
}

export async function upsertServiceAction(
  input: UpsertServiceInput
): Promise<{ ok: true; service: Service } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const payload = {
      name: input.name.trim(),
      description: input.description.trim(),
      category: input.category,
      duration_minutes: Math.max(5, Math.min(480, Math.round(input.duration_minutes))),
      price: Math.max(0, Number(input.price) || 0),
      allow_quantity: input.category === "addon" ? Boolean(input.allow_quantity) : false,
      is_active: Boolean(input.is_active),
      sort_order: input.sort_order ?? (input.category === "main" ? 1 : 10),
      updated_at: new Date().toISOString(),
    };

    if (!payload.name) {
      return { ok: false, error: "El nombre del servicio es obligatorio." };
    }

    const { data, error } = input.id
      ? await supabase
          .from("services")
          .update(payload)
          .eq("id", input.id)
          .select("*")
          .single()
      : await supabase.from("services").insert(payload).select("*").single();

    if (error || !data) {
      return {
        ok: false,
        error: error?.message || "No se pudo guardar el servicio.",
      };
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    revalidatePath("/");
    return { ok: true, service: data as Service };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error guardando servicio.",
    };
  }
}

export async function deleteServiceAction(
  serviceId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const { error } = await supabase
      .from("services")
      .delete()
      .eq("id", serviceId);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error eliminando servicio.",
    };
  }
}

export async function updateServiceSortModeAction(
  mode: ServiceSortMode
): Promise<{ ok: true; settings: SiteSettings } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();
    const safeMode: ServiceSortMode =
      mode === "price_asc" || mode === "relevance" ? mode : "price_desc";

    const { data, error } = await supabase
      .from("site_settings")
      .update({
        service_sort_mode: safeMode,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1)
      .select("*")
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: error?.message || "No se pudo guardar el orden de servicios.",
      };
    }

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/reservar");
    revalidatePath("/admin");
    return { ok: true, settings: data as SiteSettings };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error actualizando el orden de servicios.",
    };
  }
}

export async function reorderServicesAction(
  orderedIds: string[]
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const cleanIds = orderedIds.filter((id) => typeof id === "string" && id.trim());
    if (cleanIds.length === 0) {
      return { ok: true };
    }

    const updates = cleanIds.map((id, index) =>
      supabase
        .from("services")
        .update({ sort_order: index + 1, updated_at: new Date().toISOString() })
        .eq("id", id)
    );

    const results = await Promise.all(updates);
    const failed = results.find((r) => r.error);
    if (failed?.error) {
      return { ok: false, error: failed.error.message };
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    revalidatePath("/");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error reordenando servicios.",
    };
  }
}

async function broadcastBlockNoticeToClients(
  supabase: Awaited<ReturnType<typeof createClient>>,
  blocks: BlockedDate[]
): Promise<BroadcastEmailResult> {
  const [settings, clientsRes] = await Promise.all([
    getAdminSiteSettings(),
    supabase
      .from("profiles")
      .select("email, full_name")
      .eq("role", "client")
      .neq("email", ""),
  ]);

  const recipients = (clientsRes.data ?? []) as {
    email: string;
    full_name: string;
  }[];

  const firstBlock = blocks[0];
  const blockSummary =
    blocks.length === 1 && firstBlock
      ? firstBlock.start_time && firstBlock.end_time
        ? `${formatDateSpanish(firstBlock.blocked_date)} (${formatTime12h(
            firstBlock.start_time
          )} – ${formatTime12h(firstBlock.end_time)})${
            firstBlock.show_reason_to_client && firstBlock.reason
              ? ` · ${firstBlock.reason}`
              : ""
          }`
        : `${formatDateSpanish(firstBlock.blocked_date)} (todo el día)${
            firstBlock.show_reason_to_client && firstBlock.reason
              ? ` · ${firstBlock.reason}`
              : ""
          }`
      : `Se actualizaron ${blocks.length} fechas de disponibilidad en el calendario.`;

  const [emailStats] = await Promise.all([
    sendBlockedScheduleBroadcastEmail({
      brandName: settings.brand_name,
      studioReplyTo: settings.notification_email,
      blocks: blocks.map((b) => ({
        blocked_date: b.blocked_date,
        start_time: b.start_time,
        end_time: b.end_time,
        reason: b.reason,
        show_reason_to_client: Boolean(b.show_reason_to_client),
      })),
      recipients,
    }),
    sendPushToClients(
      {
        title: `📅 Aviso de disponibilidad · ${settings.brand_name}`,
        body: blockSummary,
        url: "/reservar?tab=history",
        tag: `block-notice-${Date.now()}`,
      },
      { supabase }
    ),
  ]);

  return emailStats;
}

export async function addBlockedDateRangeAction(
  startDate: string,
  endDate: string,
  reason: string,
  showReasonToClient = false,
  notifyClients = false
): Promise<
  | { ok: true; added: BlockedDate[]; notificationStats?: BroadcastEmailResult }
  | { ok: false; error: string }
> {
  try {
    const { profile } = await requireAdmin();
    const supabase = await createClient();

    const start = new Date(`${startDate}T00:00:00`);
    const end = new Date(`${endDate || startDate}T00:00:00`);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
      return { ok: false, error: "Rango de fechas no válido." };
    }

    const added: BlockedDate[] = [];
    const cursor = new Date(start);
    let safety = 0;

    while (cursor <= end && safety < 60) {
      const yyyy = cursor.getFullYear();
      const mm = String(cursor.getMonth() + 1).padStart(2, "0");
      const dd = String(cursor.getDate()).padStart(2, "0");
      const iso = `${yyyy}-${mm}-${dd}`;

      const { data: existingFull } = await supabase
        .from("blocked_dates")
        .select("id")
        .eq("blocked_date", iso)
        .is("start_time", null)
        .is("end_time", null)
        .maybeSingle();

      if (existingFull?.id) {
        const { data: updated, error } = await supabase
          .from("blocked_dates")
          .update({
            reason: reason.trim() || "Vacaciones / Sin servicio",
            show_reason_to_client: Boolean(showReasonToClient),
          })
          .eq("id", existingFull.id)
          .select("*")
          .single();
        if (error) return { ok: false, error: error.message };
        if (updated) added.push(updated as BlockedDate);
      } else {
        const { data: inserted, error } = await supabase
          .from("blocked_dates")
          .insert({
            blocked_date: iso,
            start_time: null,
            end_time: null,
            reason: reason.trim() || "Vacaciones / Sin servicio",
            show_reason_to_client: Boolean(showReasonToClient),
            created_by: profile.id,
          })
          .select("*")
          .single();
        if (error) return { ok: false, error: error.message };
        if (inserted) added.push(inserted as BlockedDate);
      }

      cursor.setDate(cursor.getDate() + 1);
      safety += 1;
    }

    let notificationStats: BroadcastEmailResult | undefined;
    if (notifyClients && added.length > 0) {
      notificationStats = await broadcastBlockNoticeToClients(supabase, added);
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true, added, notificationStats };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error bloqueando fecha.",
    };
  }
}

export async function addBlockedTimeRangeAction(
  blockedDate: string,
  startTime: string,
  endTime: string,
  reason: string,
  showReasonToClient = false,
  notifyClients = false
): Promise<
  | { ok: true; added: BlockedDate; notificationStats?: BroadcastEmailResult }
  | { ok: false; error: string }
> {
  try {
    const { profile } = await requireAdmin();
    const supabase = await createClient();

    const normStart = startTime.length === 5 ? `${startTime}:00` : startTime;
    const normEnd = endTime.length === 5 ? `${endTime}:00` : endTime;

    if (!blockedDate || !normStart || !normEnd || normEnd <= normStart) {
      return {
        ok: false,
        error: "La hora de fin debe ser posterior a la hora de inicio.",
      };
    }

    const { data, error } = await supabase
      .from("blocked_dates")
      .insert({
        blocked_date: blockedDate,
        start_time: normStart,
        end_time: normEnd,
        reason: reason.trim() || "Horario bloqueado",
        show_reason_to_client: Boolean(showReasonToClient),
        created_by: profile.id,
      })
      .select("*")
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: error?.message || "No se pudo bloquear el rango de horas.",
      };
    }

    const added = data as BlockedDate;
    let notificationStats: BroadcastEmailResult | undefined;
    if (notifyClients) {
      notificationStats = await broadcastBlockNoticeToClients(supabase, [added]);
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true, added, notificationStats };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error bloqueando horario.",
    };
  }
}

export interface UpdateBlockedDateInput {
  id: string;
  blocked_date: string;
  block_type: "full_day" | "time_range";
  start_time?: string | null;
  end_time?: string | null;
  reason: string;
  show_reason_to_client: boolean;
  notify_clients?: boolean;
}

export async function updateBlockedDateAction(
  input: UpdateBlockedDateInput
): Promise<
  | { ok: true; updated: BlockedDate; notificationStats?: BroadcastEmailResult }
  | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    if (!input.id || !input.blocked_date) {
      return { ok: false, error: "Selecciona una fecha válida." };
    }

    let normStart: string | null = null;
    let normEnd: string | null = null;

    if (input.block_type === "time_range") {
      const s = (input.start_time ?? "").trim();
      const e = (input.end_time ?? "").trim();
      normStart = s.length === 5 ? `${s}:00` : s;
      normEnd = e.length === 5 ? `${e}:00` : e;
      if (!normStart || !normEnd || normEnd <= normStart) {
        return {
          ok: false,
          error: "La hora de fin debe ser posterior a la hora de inicio.",
        };
      }
    }

    const { data, error } = await supabase
      .from("blocked_dates")
      .update({
        blocked_date: input.blocked_date,
        start_time: normStart,
        end_time: normEnd,
        reason:
          input.reason.trim() ||
          (input.block_type === "full_day"
            ? "Vacaciones / Sin servicio"
            : "Horario bloqueado"),
        show_reason_to_client: Boolean(input.show_reason_to_client),
      })
      .eq("id", input.id)
      .select("*")
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: error?.message || "No se pudo actualizar el bloqueo.",
      };
    }

    const updated = data as BlockedDate;
    let notificationStats: BroadcastEmailResult | undefined;
    if (input.notify_clients) {
      notificationStats = await broadcastBlockNoticeToClients(supabase, [
        updated,
      ]);
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true, updated, notificationStats };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error actualizando bloqueo.",
    };
  }
}

export async function notifyClientsAboutBlockAction(
  blockId: string
): Promise<
  { ok: true; notificationStats: BroadcastEmailResult } | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("blocked_dates")
      .select("*")
      .eq("id", blockId)
      .single();

    if (error || !data) {
      return { ok: false, error: "No se encontró el bloqueo seleccionado." };
    }

    const notificationStats = await broadcastBlockNoticeToClients(supabase, [
      data as BlockedDate,
    ]);
    return { ok: true, notificationStats };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error enviando notificación a clientas.",
    };
  }
}

export async function removeBlockedDateAction(
  id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const { error } = await supabase
      .from("blocked_dates")
      .delete()
      .eq("id", id);

    if (error) {
      return { ok: false, error: error.message };
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error desbloqueando fecha.",
    };
  }
}

export interface UpdateScheduleSettingsInput {
  working_days: number[];
  work_start_time: string;
  work_end_time: string;
  slot_interval_minutes: number;
  reminder_enabled: boolean;
  reminder_hours_before: number;
  min_booking_notice_hours: number;
  max_booking_advance_days: number;
}

export async function updateScheduleSettingsAction(
  input: UpdateScheduleSettingsInput
): Promise<{ ok: true; settings: SiteSettings } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const cleanDays = Array.from(
      new Set(
        input.working_days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      )
    );

    if (cleanDays.length === 0) {
      return {
        ok: false,
        error: "Debes seleccionar al menos un día laboral.",
      };
    }

    const startTime =
      input.work_start_time.length === 5
        ? `${input.work_start_time}:00`
        : input.work_start_time;
    const endTime =
      input.work_end_time.length === 5
        ? `${input.work_end_time}:00`
        : input.work_end_time;

    if (endTime <= startTime) {
      return {
        ok: false,
        error: "La hora de cierre debe ser posterior a la hora de inicio.",
      };
    }

    const hoursBefore = Math.max(
      1,
      Math.min(168, Math.round(Number(input.reminder_hours_before) || 24))
    );
    const minNotice = Math.max(
      0,
      Math.min(720, Math.round(Number(input.min_booking_notice_hours) || 0))
    );
    const maxAdvance = Math.max(
      1,
      Math.min(365, Math.round(Number(input.max_booking_advance_days) || 30))
    );

    const { data, error } = await supabase
      .from("site_settings")
      .update({
        working_days: cleanDays,
        work_start_time: startTime,
        work_end_time: endTime,
        slot_interval_minutes: [15, 30, 60].includes(input.slot_interval_minutes)
          ? input.slot_interval_minutes
          : 30,
        reminder_enabled: Boolean(input.reminder_enabled),
        reminder_hours_before: hoursBefore,
        min_booking_notice_hours: minNotice,
        max_booking_advance_days: maxAdvance,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1)
      .select("*")
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: error?.message || "No se pudo guardar el horario y antelación.",
      };
    }

    revalidatePath("/", "layout");
    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true, settings: data as SiteSettings };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error guardando horarios.",
    };
  }
}

export async function runRemindersNowAction(): Promise<
  { ok: true; result: DispatchRemindersResult } | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();
    const result = await dispatchDueReminders({
      authenticatedSupabase: supabase,
    });
    revalidatePath("/admin");
    return { ok: true, result };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "No se pudieron enviar los recordatorios.",
    };
  }
}

export async function getVisitAnalyticsAction(): Promise<
  { ok: true; summary: VisitAnalyticsSummary } | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const now = new Date();
    const since30d = new Date(now.getTime() - 30 * 86_400_000).toISOString();
    const since7dMs = now.getTime() - 7 * 86_400_000;

    const tz = "America/Bogota";
    const toDateKey = (date: Date) =>
      new Intl.DateTimeFormat("en-CA", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(date);

    const todayKey = toDateKey(now);

    const [visitsRes, apptsRes, adminProfilesRes] = await Promise.all([
      supabase
        .from("page_visits")
        .select("path, visitor_id, device_type, referrer, visited_at, user_id")
        .gte("visited_at", since30d)
        .order("visited_at", { ascending: false })
        .limit(5000),
      supabase
        .from("appointments")
        .select("status, total_price, created_at")
        .gte("created_at", since30d)
        .limit(2000),
      supabase.from("profiles").select("id").eq("role", "admin"),
    ]);

    if (visitsRes.error) {
      return { ok: false, error: visitsRes.error.message };
    }

    const adminIds = new Set<string>(
      ((adminProfilesRes.data ?? []) as { id: string }[]).map((a) => a.id)
    );

    const visits = ((visitsRes.data ?? []) as {
      path: string;
      visitor_id: string;
      device_type: "mobile" | "tablet" | "desktop";
      referrer: string;
      visited_at: string;
      user_id: string | null;
    }[]).filter((v) => !v.user_id || !adminIds.has(v.user_id));

    const appts = (apptsRes.data ?? []) as {
      status: AppointmentStatus;
      total_price: number;
      created_at: string;
    }[];

    let totalToday = 0;
    let totalLast7Days = 0;
    const unique30 = new Set<string>();
    const deviceCounts: Record<"mobile" | "tablet" | "desktop", number> = {
      mobile: 0,
      tablet: 0,
      desktop: 0,
    };
    const pageCounts = new Map<string, number>();
    const refCounts = new Map<string, number>();

    // Prepare 14-day series buckets
    const dailyMap = new Map<
      string,
      { date: string; label: string; visits: number; visitors: Set<string> }
    >();
    for (let i = 13; i >= 0; i -= 1) {
      const d = new Date(now.getTime() - i * 86_400_000);
      const key = toDateKey(d);
      const label = new Intl.DateTimeFormat("es-CO", {
        timeZone: tz,
        day: "numeric",
        month: "short",
      }).format(d);
      dailyMap.set(key, { date: key, label, visits: 0, visitors: new Set() });
    }

    for (const v of visits) {
      const d = new Date(v.visited_at);
      const key = toDateKey(d);
      if (key === todayKey) totalToday += 1;
      if (d.getTime() >= since7dMs) totalLast7Days += 1;
      unique30.add(v.visitor_id);

      deviceCounts[v.device_type] = (deviceCounts[v.device_type] ?? 0) + 1;
      pageCounts.set(v.path, (pageCounts.get(v.path) ?? 0) + 1);

      const source = v.referrer?.trim() || "Directo / WhatsApp";
      refCounts.set(source, (refCounts.get(source) ?? 0) + 1);

      const bucket = dailyMap.get(key);
      if (bucket) {
        bucket.visits += 1;
        bucket.visitors.add(v.visitor_id);
      }
    }

    const totalLast30Days = visits.length;
    const uniqueVisitors30Days = unique30.size;

    const PAGE_LABELS: Record<string, string> = {
      "/": "Inicio y Catálogo",
      "/login": "Inicio de Sesión",
      "/reservar": "Panel de Reservas",
      "/privacidad": "Política de Privacidad",
    };

    const byDevice = (
      [
        { device: "mobile", label: "Celular" },
        { device: "desktop", label: "Computador" },
        { device: "tablet", label: "Tablet" },
      ] as const
    ).map((item) => ({
      device: item.device,
      label: item.label,
      count: deviceCounts[item.device],
      percent:
        totalLast30Days > 0
          ? Math.round((deviceCounts[item.device] / totalLast30Days) * 100)
          : 0,
    }));

    const topPages = Array.from(pageCounts.entries())
      .map(([path, count]) => ({
        path,
        label: PAGE_LABELS[path] || path,
        count,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const topReferrers = Array.from(refCounts.entries())
      .map(([source, count]) => ({ source, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const appointmentsByStatus30d = {
      pending: 0,
      confirmed: 0,
      completed: 0,
      cancelled: 0,
      revenue: 0,
    };
    for (const a of appts) {
      appointmentsByStatus30d[a.status] += 1;
      if (a.status !== "cancelled") {
        appointmentsByStatus30d.revenue += Number(a.total_price || 0);
      }
    }

    const conversionRate30Days =
      uniqueVisitors30Days > 0
        ? Math.min(
            100,
            Math.round((appts.length / uniqueVisitors30Days) * 100)
          )
        : 0;

    return {
      ok: true,
      summary: {
        totalToday,
        totalLast7Days,
        totalLast30Days,
        uniqueVisitors30Days,
        conversionRate30Days,
        appointmentsLast30Days: appts.length,
        dailySeries: Array.from(dailyMap.values()).map((b) => ({
          date: b.date,
          label: b.label,
          visits: b.visits,
          unique: b.visitors.size,
        })),
        byDevice,
        topPages,
        topReferrers,
        appointmentsByStatus30d,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Error cargando estadísticas.",
    };
  }
}

export async function getClientsDirectoryAction(): Promise<
  { ok: true; clients: ClientDirectoryEntry[] } | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const [profilesRes, manualRes, apptsRes, pushRes, settings] =
      await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .eq("role", "client")
          .order("created_at", { ascending: false }),
        supabase
          .from("manual_clients")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("appointments")
          .select("client_id, client_email, status, total_price, appointment_date")
          .order("appointment_date", { ascending: false }),
        supabase.rpc("get_push_subscriptions_for_dispatch", {
          p_secret: process.env.REMINDER_RPC_SECRET ?? null,
          p_target_role: "client",
        }),
        getAdminSiteSettings(),
      ]);

    if (profilesRes.error) {
      return { ok: false, error: profilesRes.error.message };
    }

    const loyaltyCfg = resolveLoyaltyConfig(settings.loyalty_config);

    const pushUserIds = new Set<string>(
      Array.isArray(pushRes.data)
        ? (pushRes.data as { user_id: string }[]).map((r) => r.user_id)
        : []
    );

    const appts = (apptsRes.data ?? []) as {
      client_id: string;
      client_email: string;
      status: AppointmentStatus;
      total_price: number;
      appointment_date: string;
    }[];

    const todayISO = new Intl.DateTimeFormat("en-CA", {
      timeZone: settings.studio_timezone || "America/Bogota",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    const stampCutoffISO = addDaysToISO(todayISO, -loyaltyCfg.stampsWindowDays);

    const statsByKey = new Map<
      string,
      {
        total: number;
        completed: number;
        completedInWindow: number;
        upcoming: number;
        spent: number;
        lastDate: string | null;
      }
    >();

    for (const a of appts) {
      const keys = new Set<string>();
      if (a.client_id) keys.add(a.client_id);
      if (a.client_email) keys.add(a.client_email.trim().toLowerCase());

      for (const k of keys) {
        const curr = statsByKey.get(k) ?? {
          total: 0,
          completed: 0,
          completedInWindow: 0,
          upcoming: 0,
          spent: 0,
          lastDate: null,
        };
        curr.total += 1;
        if (a.status === "completed") {
          curr.completed += 1;
          curr.spent += Number(a.total_price) || 0;
          if (a.appointment_date >= stampCutoffISO) {
            curr.completedInWindow += 1;
          }
        }
        if (
          (a.status === "pending" || a.status === "confirmed") &&
          a.appointment_date >= todayISO
        ) {
          curr.upcoming += 1;
        }
        if (!curr.lastDate || a.appointment_date > curr.lastDate) {
          curr.lastDate = a.appointment_date;
        }
        statsByKey.set(k, curr);
      }
    }

    const profiles = (profilesRes.data ?? []) as {
      id: string;
      email: string;
      full_name: string;
      phone: string;
      birth_date: string | null;
      manual_stamp_adjustment?: number;
      loyalty_rewards_redeemed?: number;
      created_at: string;
    }[];

    const registeredEmails = new Set<string>();
    const clients: ClientDirectoryEntry[] = profiles.map((p) => {
      const lowerEmail = (p.email || "").trim().toLowerCase();
      if (lowerEmail) registeredEmails.add(lowerEmail);

      const st =
        statsByKey.get(p.id) ??
        (lowerEmail ? statsByKey.get(lowerEmail) : undefined) ?? {
          total: 0,
          completed: 0,
          completedInWindow: 0,
          upcoming: 0,
          spent: 0,
          lastDate: null,
        };

      const adj = Number(p.manual_stamp_adjustment) || 0;
      const redeemed = Math.max(0, Number(p.loyalty_rewards_redeemed) || 0);
      const currentStamps = Math.max(
        0,
        st.completedInWindow + adj - redeemed * loyaltyCfg.stampsRequired
      );

      return {
        id: p.id,
        email: p.email || "",
        full_name: p.full_name || "Sin nombre",
        phone: p.phone || "",
        birth_date: p.birth_date ?? null,
        created_at: p.created_at,
        totalAppointments: st.total,
        completedAppointments: st.completed,
        upcomingAppointments: st.upcoming,
        totalSpentCompleted: st.spent,
        lastAppointmentDate: st.lastDate,
        hasPushEnabled: pushUserIds.has(p.id),
        isManual: false,
        manualStampAdjustment: adj,
        loyaltyRewardsRedeemed: redeemed,
        currentStamps,
        stampsRequired: loyaltyCfg.stampsRequired,
      };
    });

    // Gracefully merge manual_clients (ignored cleanly if migration 0016 hasn't run yet)
    if (!manualRes.error && Array.isArray(manualRes.data)) {
      const manualRows = manualRes.data as {
        id: string;
        email: string;
        full_name: string;
        phone: string;
        birth_date: string | null;
        manual_stamp_adjustment?: number;
        notes?: string;
        created_at: string;
      }[];

      for (const m of manualRows) {
        const lowerEmail = (m.email || "").trim().toLowerCase();
        if (lowerEmail && registeredEmails.has(lowerEmail)) continue;
        const st = (lowerEmail ? statsByKey.get(lowerEmail) : undefined) ?? {
          total: 0,
          completed: 0,
          completedInWindow: 0,
          upcoming: 0,
          spent: 0,
          lastDate: null,
        };
        const adj = Number(m.manual_stamp_adjustment) || 0;
        const currentStamps = Math.max(0, st.completedInWindow + adj);

        clients.push({
          id: m.id,
          email: m.email || "",
          full_name: m.full_name || "Sin nombre",
          phone: m.phone || "",
          birth_date: m.birth_date ?? null,
          created_at: m.created_at,
          totalAppointments: st.total,
          completedAppointments: st.completed,
          upcomingAppointments: st.upcoming,
          totalSpentCompleted: st.spent,
          lastAppointmentDate: st.lastDate,
          hasPushEnabled: false,
          isManual: true,
          notes: m.notes || "",
          manualStampAdjustment: adj,
          loyaltyRewardsRedeemed: 0,
          currentStamps,
          stampsRequired: loyaltyCfg.stampsRequired,
        });
      }
    }

    clients.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { ok: true, clients };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Error cargando directorio de clientas.",
    };
  }
}

export interface UpdateSiteSettingsInput {
  brand_name: string;
  brand_tagline: string;
  logo_url: string;
  theme_preset: ThemePresetId;
  custom_primary: string | null;
  custom_accent: string | null;
  custom_background: string | null;
  custom_surface?: string | null;
  custom_foreground?: string | null;
  font_pairing?: FontPairingId;
  border_radius?: BorderRadiusStyle;
  saved_custom_themes?: CustomThemePreset[];
  seasonal_theme?: SeasonalThemeId;
  seasonal_banner_text?: string;
  seasonal_intensity?: SeasonalIntensity;
  seasonal_start_date?: string | null;
  seasonal_end_date?: string | null;
  seasonal_banner_enabled?: boolean;
  seasonal_banner_bg?: string | null;
  seasonal_banner_text_color?: string | null;
  currency_code: string;
  currency_locale: string;
  notification_email: string;
  work_start_time: string;
  work_end_time: string;
  slot_interval_minutes: number;
}

export async function updateSiteSettingsAction(
  input: UpdateSiteSettingsInput
): Promise<{ ok: true; settings: SiteSettings } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const validSeasons: SeasonalThemeId[] = [
      "none",
      "christmas",
      "valentine",
      "spring",
      "mothers_day",
      "halloween",
      "new_year",
    ];
    const safeSeason: SeasonalThemeId =
      input.seasonal_theme && validSeasons.includes(input.seasonal_theme)
        ? input.seasonal_theme
        : "none";

    const validFonts: FontPairingId[] = [
      "editorial",
      "minimal",
      "modern_chic",
      "soft_luxe",
    ];
    const safeFont: FontPairingId =
      input.font_pairing && validFonts.includes(input.font_pairing)
        ? input.font_pairing
        : "editorial";

    const validRadius: BorderRadiusStyle[] = ["sharp", "soft", "pill"];
    const safeRadius: BorderRadiusStyle =
      input.border_radius && validRadius.includes(input.border_radius)
        ? input.border_radius
        : "soft";

    const validIntensity: SeasonalIntensity[] = ["subtle", "medium", "festive"];
    const safeIntensity: SeasonalIntensity =
      input.seasonal_intensity &&
      validIntensity.includes(input.seasonal_intensity)
        ? input.seasonal_intensity
        : "subtle";

    const cleanDateOrNull = (val?: string | null) =>
      val && /^\d{4}-\d{2}-\d{2}$/.test(val.trim()) ? val.trim() : null;

    const cleanSavedThemes = Array.isArray(input.saved_custom_themes)
      ? input.saved_custom_themes
          .filter(
            (t) =>
              t &&
              typeof t.id === "string" &&
              typeof t.name === "string" &&
              t.name.trim().length > 0
          )
          .slice(0, 20)
      : undefined;

    const safeLogoUrl = isSafeLogoUrl(input.logo_url)
      ? input.logo_url.trim()
      : "/amelia-logo.jpg";

    const payload: Record<string, unknown> = {
      brand_name: input.brand_name.trim() || "AMELIA",
      brand_tagline: input.brand_tagline.trim(),
      logo_url: safeLogoUrl,
      theme_preset: input.theme_preset,
      custom_primary: input.custom_primary?.trim() || null,
      custom_accent: input.custom_accent?.trim() || null,
      custom_background: input.custom_background?.trim() || null,
      custom_surface: input.custom_surface?.trim() || null,
      custom_foreground: input.custom_foreground?.trim() || null,
      font_pairing: safeFont,
      border_radius: safeRadius,
      seasonal_theme: safeSeason,
      seasonal_banner_text: (input.seasonal_banner_text ?? "").trim().slice(0, 180),
      seasonal_intensity: safeIntensity,
      seasonal_start_date: cleanDateOrNull(input.seasonal_start_date),
      seasonal_end_date: cleanDateOrNull(input.seasonal_end_date),
      seasonal_banner_enabled: input.seasonal_banner_enabled !== false,
      seasonal_banner_bg: input.seasonal_banner_bg?.trim() || null,
      seasonal_banner_text_color: input.seasonal_banner_text_color?.trim() || null,
      currency_code: input.currency_code || "COP",
      currency_locale: input.currency_locale || "es-CO",
      notification_email:
        input.notification_email.trim() ||
        process.env.NOTIFICATION_TO_EMAIL?.trim() ||
        "",
      work_start_time:
        input.work_start_time.length === 5
          ? `${input.work_start_time}:00`
          : input.work_start_time,
      work_end_time:
        input.work_end_time.length === 5
          ? `${input.work_end_time}:00`
          : input.work_end_time,
      slot_interval_minutes: [15, 30, 60].includes(input.slot_interval_minutes)
        ? input.slot_interval_minutes
        : 30,
      updated_at: new Date().toISOString(),
    };

    if (cleanSavedThemes !== undefined) {
      payload.saved_custom_themes = cleanSavedThemes;
    }

    const { data, error } = await supabase
      .from("site_settings")
      .update(payload)
      .eq("id", 1)
      .select("*")
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: error?.message || "No se pudo guardar la configuración.",
      };
    }

    revalidatePath("/", "layout");
    revalidatePath("/");
    revalidatePath("/login");
    revalidatePath("/reservar");
    revalidatePath("/admin");
    return { ok: true, settings: data as SiteSettings };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error guardando marca y tema.",
    };
  }
}

export interface UpsertPromotionInput {
  id?: string;
  code: string;
  title: string;
  description: string;
  discount_type: DiscountType;
  discount_value: number;
  is_birthday_promo: boolean;
  is_active: boolean;
  valid_from?: string | null;
  valid_until?: string | null;
  max_uses?: number | null;
}

export async function getPromotionsAndAnnouncementsAction(): Promise<
  | {
      ok: true;
      promotions: Promotion[];
      announcements: Announcement[];
      clientStats: { totalClients: number; birthdayMonthClients: number };
    }
  | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const [promosRes, announcementsRes, clientsRes] = await Promise.all([
      supabase
        .from("promotions")
        .select("*")
        .order("is_birthday_promo", { ascending: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("announcements")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(40),
      supabase
        .from("profiles")
        .select("email, birth_date")
        .eq("role", "client")
        .neq("email", ""),
    ]);

    if (promosRes.error) return { ok: false, error: promosRes.error.message };
    if (announcementsRes.error)
      return { ok: false, error: announcementsRes.error.message };

    const clients = (clientsRes.data ?? []) as {
      email: string;
      birth_date: string | null;
    }[];
    const currentMonth = new Date().getMonth() + 1;
    const birthdayMonthClients = clients.filter(
      (c) => c.birth_date && Number(c.birth_date.split("-")[1]) === currentMonth
    ).length;

    return {
      ok: true,
      promotions: (promosRes.data ?? []) as Promotion[],
      announcements: (announcementsRes.data ?? []) as Announcement[],
      clientStats: {
        totalClients: clients.length,
        birthdayMonthClients,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error cargando bonos y promociones.",
    };
  }
}

export async function upsertPromotionAction(
  input: UpsertPromotionInput
): Promise<{ ok: true; promotion: Promotion } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const cleanCode = input.code
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, "");
    const cleanTitle = input.title.trim();
    const numericValue = Number(input.discount_value);

    if (!cleanCode || cleanCode.length < 3) {
      return {
        ok: false,
        error: "El código debe tener al menos 3 letras o números.",
      };
    }
    if (!cleanTitle) {
      return { ok: false, error: "Escribe un título para el bono o promoción." };
    }
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      return { ok: false, error: "Ingresa un valor de descuento mayor a 0." };
    }
    if (input.discount_type === "percentage" && numericValue > 100) {
      return {
        ok: false,
        error: "El porcentaje de descuento no puede superar el 100%.",
      };
    }

    const payload = {
      code: cleanCode,
      title: cleanTitle,
      description: input.description.trim(),
      discount_type: input.discount_type,
      discount_value: numericValue,
      is_birthday_promo: Boolean(input.is_birthday_promo),
      is_active: Boolean(input.is_active),
      valid_from: input.valid_from?.trim() || null,
      valid_until: input.valid_until?.trim() || null,
      max_uses:
        input.max_uses && Number(input.max_uses) > 0
          ? Math.floor(Number(input.max_uses))
          : null,
      updated_at: new Date().toISOString(),
    };

    const { data, error } = input.id
      ? await supabase
          .from("promotions")
          .update(payload)
          .eq("id", input.id)
          .select("*")
          .single()
      : await supabase
          .from("promotions")
          .insert(payload)
          .select("*")
          .single();

    if (error || !data) {
      if (error?.message?.toLowerCase().includes("unique")) {
        return {
          ok: false,
          error: `Ya existe otro bono con el código "${cleanCode}". Usa otro código.`,
        };
      }
      return {
        ok: false,
        error: error?.message || "No se pudo guardar el bono.",
      };
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true, promotion: data as Promotion };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error guardando promoción.",
    };
  }
}

export async function deletePromotionAction(
  id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();
    const { error } = await supabase.from("promotions").delete().eq("id", id);
    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error eliminando bono.",
    };
  }
}

export async function sendAnnouncementAction(input: {
  title: string;
  message: string;
  promoId?: string | null;
  targetAudience: "all_clients" | "birthday_month";
  announcementKind?: "promo" | "info" | "legal";
  scheduledFor?: string | null;
}): Promise<
  | {
      ok: true;
      announcement: Announcement;
      stats: BroadcastEmailResult;
      scheduled?: boolean;
    }
  | { ok: false; error: string }
> {
  try {
    const [{ profile }, settings] = await Promise.all([
      requireAdmin(),
      getAdminSiteSettings(),
    ]);
    const supabase = await createClient();

    const cleanTitle = input.title.trim();
    const cleanMessage = input.message.trim();
    if (!cleanTitle || !cleanMessage) {
      return {
        ok: false,
        error: "Escribe un título y un mensaje para enviar el aviso.",
      };
    }

    const announcementKind: "promo" | "info" | "legal" =
      input.announcementKind === "legal"
        ? "legal"
        : input.announcementKind === "info"
        ? "info"
        : "promo";
    const isLegalNotice = announcementKind === "legal";
    const isInfoNotice = announcementKind === "info";

    // Optional scheduled future dispatch
    if (input.scheduledFor && input.scheduledFor.trim()) {
      const scheduledDate = new Date(input.scheduledFor);
      if (Number.isNaN(scheduledDate.getTime())) {
        return {
          ok: false,
          error: "La fecha u hora programada no es válida.",
        };
      }
      if (scheduledDate.getTime() <= Date.now() + 60_000) {
        return {
          ok: false,
          error:
            "Elige una fecha y hora futura (al menos 2 minutos desde ahora) para programar el envío.",
        };
      }

      const { data: scheduledRow, error: schedErr } = await supabase
        .from("announcements")
        .insert({
          title: cleanTitle,
          message: cleanMessage,
          promo_id: announcementKind === "promo" && input.promoId ? input.promoId : null,
          target_audience: input.targetAudience,
          sent_count: 0,
          status: "scheduled",
          scheduled_for: scheduledDate.toISOString(),
          announcement_kind: announcementKind,
          created_by: profile.id,
        })
        .select("*")
        .single();

      if (schedErr || !scheduledRow) {
        if (schedErr?.message?.includes("scheduled_for")) {
          return {
            ok: false,
            error:
              "Falta ejecutar la migración 0017 en Supabase para habilitar avisos programados.",
          };
        }
        return {
          ok: false,
          error: schedErr?.message || "No se pudo programar el aviso.",
        };
      }

      revalidatePath("/admin");
      return {
        ok: true,
        announcement: scheduledRow as Announcement,
        stats: { total: 0, sent: 0, failed: 0 },
        scheduled: true,
      };
    }

    const { data: clientsData, error: clientsErr } = await supabase
      .from("profiles")
      .select("email, full_name, birth_date")
      .eq("role", "client")
      .neq("email", "");

    if (clientsErr) return { ok: false, error: clientsErr.message };

    const allClients = (clientsData ?? []) as {
      email: string;
      full_name: string;
      birth_date: string | null;
    }[];

    const currentMonth = new Date().getMonth() + 1;
    const targetRecipients =
      input.targetAudience === "birthday_month"
        ? allClients.filter(
            (c) =>
              c.birth_date &&
              Number(c.birth_date.split("-")[1]) === currentMonth
          )
        : allClients;

    if (targetRecipients.length === 0) {
      return {
        ok: false,
        error:
          input.targetAudience === "birthday_month"
            ? "No hay clientas registradas que cumplan años este mes todavía."
            : "No hay clientas registradas con correo para enviar avisos.",
      };
    }

    let attachedPromo: Promotion | null = null;
    if (input.promoId) {
      const { data: promoData } = await supabase
        .from("promotions")
        .select("*")
        .eq("id", input.promoId)
        .maybeSingle();
      if (promoData) attachedPromo = promoData as Promotion;
    }

    const promoEmailPayload = attachedPromo
      ? {
          code: attachedPromo.code,
          title: attachedPromo.title,
          discountLabel:
            attachedPromo.discount_type === "percentage"
              ? `${Number(attachedPromo.discount_value)}% de descuento`
              : `${formatCurrency(
                  Number(attachedPromo.discount_value),
                  settings.currency_code,
                  settings.currency_locale
                )} de descuento`,
          validUntil: attachedPromo.valid_until,
        }
      : null;

    const [stats] = await Promise.all([
      sendPromotionalAnnouncementEmail({
        brandName: settings.brand_name,
        studioReplyTo: settings.notification_email,
        title: cleanTitle,
        message: cleanMessage,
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
        promo: announcementKind === "promo" ? promoEmailPayload : null,
        recipients: targetRecipients.map((r) => ({
          email: r.email,
          full_name: r.full_name || "Clienta",
        })),
      }),
      sendPushToClients(
        {
          title: cleanTitle,
          body:
            announcementKind === "promo" && promoEmailPayload
              ? `${cleanMessage} · Código: ${promoEmailPayload.code} (${promoEmailPayload.discountLabel})`
              : cleanMessage,
          url: isLegalNotice ? "/privacidad" : "/reservar?tab=history",
          tag: `announcement-${Date.now()}`,
        },
        {
          birthdayMonth:
            input.targetAudience === "birthday_month" ? currentMonth : null,
          supabase,
        }
      ),
    ]);

    const nowIso = new Date().toISOString();
    let savedAnnouncement: Announcement | null = null;
    let logErr: { message: string } | null = null;

    const primaryInsert = await supabase
      .from("announcements")
      .insert({
        title: cleanTitle,
        message: cleanMessage,
        promo_id: attachedPromo?.id ?? null,
        target_audience: input.targetAudience,
        sent_count: stats.sent,
        status: "sent",
        sent_at: nowIso,
        announcement_kind: announcementKind,
        created_by: profile.id,
      })
      .select("*")
      .single();

    if (
      primaryInsert.error &&
      primaryInsert.error.message.includes("announcement_kind")
    ) {
      // Fallback if migration 0017 is pending
      const fallbackInsert = await supabase
        .from("announcements")
        .insert({
          title: cleanTitle,
          message: cleanMessage,
          promo_id: attachedPromo?.id ?? null,
          target_audience: input.targetAudience,
          sent_count: stats.sent,
          created_by: profile.id,
        })
        .select("*")
        .single();
      savedAnnouncement = (fallbackInsert.data as Announcement) ?? null;
      logErr = fallbackInsert.error;
    } else {
      savedAnnouncement = (primaryInsert.data as Announcement) ?? null;
      logErr = primaryInsert.error;
    }

    if (logErr || !savedAnnouncement) {
      return {
        ok: false,
        error:
          logErr?.message ||
          "Se envió el aviso pero no se pudo guardar en el historial.",
      };
    }

    revalidatePath("/admin");
    return {
      ok: true,
      announcement: savedAnnouncement,
      stats,
      scheduled: false,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error enviando el aviso de promoción.",
    };
  }
}

/**
 * Updates ONLY `site_settings.theme_studio_config` (JSONB) without touching any
 * classic theme columns so Production (`main`) remains 100% isolated.
 */
export async function updateThemeStudioConfigAction(
  rawConfig: ThemeStudioConfig | null
): Promise<
  { ok: true; settings: SiteSettings } | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();
    const currentSettings = await getAdminSiteSettings();

    let nextConfig: ThemeStudioConfig | null = null;
    if (rawConfig !== null) {
      const parsed = themeStudioPayloadSchema.safeParse(rawConfig);
      if (!parsed.success) {
        return {
          ok: false,
          error: "El formato de configuración del tema modular es inválido.",
        };
      }
      nextConfig = sanitizeThemeStudioConfig(rawConfig, currentSettings);
    }

    const { data, error } = await supabase
      .from("site_settings")
      .update({
        theme_studio_config: nextConfig,
      })
      .eq("id", 1)
      .select("*")
      .single();

    if (error || !data) {
      if (error?.message?.includes("theme_studio_config")) {
        return {
          ok: false,
          error:
            "Falta ejecutar la migración 0014 en Supabase para guardar el Estudio Modular v2.",
        };
      }
      return {
        ok: false,
        error:
          error?.message ||
          "No se pudo guardar la configuración del tema modular.",
      };
    }

    revalidatePath("/");
    revalidatePath("/login");
    revalidatePath("/reservar");
    revalidatePath("/admin");
    revalidatePath("/privacidad");

    return { ok: true, settings: data as SiteSettings };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error guardando el tema modular.",
    };
  }
}

export async function updateScheduledAnnouncementAction(input: {
  id: string;
  title: string;
  message: string;
  promoId?: string | null;
  targetAudience: "all_clients" | "birthday_month";
  announcementKind?: "promo" | "info" | "legal";
  scheduledFor: string;
}): Promise<
  { ok: true; announcement: Announcement } | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const cleanTitle = input.title.trim();
    const cleanMessage = input.message.trim();
    if (!cleanTitle || !cleanMessage) {
      return {
        ok: false,
        error: "Escribe un título y un mensaje para guardar el aviso.",
      };
    }

    const scheduledDate = new Date(input.scheduledFor);
    if (Number.isNaN(scheduledDate.getTime())) {
      return {
        ok: false,
        error: "La fecha u hora programada no es válida.",
      };
    }
    if (scheduledDate.getTime() <= Date.now() + 60_000) {
      return {
        ok: false,
        error:
          "Elige una fecha y hora futura (al menos 2 minutos desde ahora).",
      };
    }

    const announcementKind: "promo" | "info" | "legal" =
      input.announcementKind === "legal"
        ? "legal"
        : input.announcementKind === "info"
        ? "info"
        : "promo";

    const { data, error } = await supabase
      .from("announcements")
      .update({
        title: cleanTitle,
        message: cleanMessage,
        promo_id:
          announcementKind === "promo" && input.promoId ? input.promoId : null,
        target_audience: input.targetAudience,
        announcement_kind: announcementKind,
        scheduled_for: scheduledDate.toISOString(),
      })
      .eq("id", input.id)
      .eq("status", "scheduled")
      .select("*")
      .single();

    if (error || !data) {
      return {
        ok: false,
        error:
          error?.message ||
          "No se pudo actualizar el aviso programado (tal vez ya fue enviado o cancelado).",
      };
    }

    revalidatePath("/admin");
    return { ok: true, announcement: data as Announcement };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error actualizando el aviso programado.",
    };
  }
}

export async function cancelScheduledAnnouncementAction(
  id: string
): Promise<
  { ok: true; announcement: Announcement } | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("announcements")
      .update({ status: "cancelled" })
      .eq("id", id)
      .eq("status", "scheduled")
      .select("*")
      .single();

    if (error || !data) {
      return {
        ok: false,
        error:
          error?.message ||
          "No se pudo cancelar el aviso programado (tal vez ya fue enviado).",
      };
    }

    revalidatePath("/admin");
    return { ok: true, announcement: data as Announcement };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error cancelando aviso programado.",
    };
  }
}

export async function sendScheduledAnnouncementNowAction(
  id: string
): Promise<
  | { ok: true; announcement: Announcement; stats: BroadcastEmailResult }
  | { ok: false; error: string }
> {
  try {
    const [, settings] = await Promise.all([
      requireAdmin(),
      getAdminSiteSettings(),
    ]);
    const supabase = await createClient();

    // Claim row atomically so it can't be sent twice
    const { data: claimed, error: claimErr } = await supabase
      .from("announcements")
      .update({ status: "sent", sent_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", "scheduled")
      .select("*")
      .single();

    if (claimErr || !claimed) {
      return {
        ok: false,
        error:
          claimErr?.message ||
          "Este aviso ya fue enviado o cancelado anteriormente.",
      };
    }

    const ann = claimed as Announcement;

    const { data: clientsData, error: clientsErr } = await supabase
      .from("profiles")
      .select("email, full_name, birth_date")
      .eq("role", "client")
      .neq("email", "");

    if (clientsErr) return { ok: false, error: clientsErr.message };

    const allClients = (clientsData ?? []) as {
      email: string;
      full_name: string;
      birth_date: string | null;
    }[];

    const currentMonth = new Date().getMonth() + 1;
    const targetRecipients =
      ann.target_audience === "birthday_month"
        ? allClients.filter(
            (c) =>
              c.birth_date &&
              Number(c.birth_date.split("-")[1]) === currentMonth
          )
        : allClients;

    const annKind = ann.announcement_kind ?? "promo";
    const isLegalNotice = annKind === "legal";
    const isInfoNotice = annKind === "info";

    let attachedPromo: Promotion | null = null;
    if (ann.promo_id && annKind === "promo") {
      const { data: promoData } = await supabase
        .from("promotions")
        .select("*")
        .eq("id", ann.promo_id)
        .maybeSingle();
      if (promoData) attachedPromo = promoData as Promotion;
    }

    const promoEmailPayload = attachedPromo
      ? {
          code: attachedPromo.code,
          title: attachedPromo.title,
          discountLabel:
            attachedPromo.discount_type === "percentage"
              ? `${Number(attachedPromo.discount_value)}% de descuento`
              : `${formatCurrency(
                  Number(attachedPromo.discount_value),
                  settings.currency_code,
                  settings.currency_locale
                )} de descuento`,
          validUntil: attachedPromo.valid_until,
        }
      : null;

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
        promo: annKind === "promo" ? promoEmailPayload : null,
        recipients: targetRecipients.map((r) => ({
          email: r.email,
          full_name: r.full_name || "Clienta",
        })),
      }),
      sendPushToClients(
        {
          title: ann.title,
          body:
            annKind === "promo" && promoEmailPayload
              ? `${ann.message} · Código: ${promoEmailPayload.code} (${promoEmailPayload.discountLabel})`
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

    const { data: finalRow } = await supabase
      .from("announcements")
      .update({ sent_count: stats.sent })
      .eq("id", ann.id)
      .select("*")
      .single();

    revalidatePath("/admin");
    return {
      ok: true,
      announcement: (finalRow as Announcement) ?? {
        ...ann,
        sent_count: stats.sent,
      },
      stats,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error enviando el aviso programado.",
    };
  }
}

export async function adminCreateClientAction(input: {
  full_name: string;
  email: string;
  phone: string;
  birth_date: string | null;
  notes?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const cleanName = input.full_name.trim().slice(0, 120);
    const cleanEmail = input.email.trim().toLowerCase().slice(0, 160);
    const cleanPhone = input.phone.trim().slice(0, 40);
    const cleanBirth =
      input.birth_date && /^\d{4}-\d{2}-\d{2}$/.test(input.birth_date)
        ? input.birth_date
        : null;
    const cleanNotes = (input.notes ?? "").trim().slice(0, 300);

    if (!cleanName) {
      return { ok: false, error: "Ingresa el nombre completo de la clienta." };
    }

    if (cleanEmail) {
      const [existingProf, existingManual] = await Promise.all([
        supabase
          .from("profiles")
          .select("id")
          .ilike("email", cleanEmail)
          .maybeSingle(),
        supabase
          .from("manual_clients")
          .select("id")
          .ilike("email", cleanEmail)
          .maybeSingle(),
      ]);

      if (existingProf.data?.id || existingManual.data?.id) {
        return {
          ok: false,
          error: "Ya existe una clienta registrada con ese correo electrónico.",
        };
      }
    }

    const { error } = await supabase.from("manual_clients").insert({
      full_name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      birth_date: cleanBirth,
      notes: cleanNotes,
    });

    if (error) {
      if (error.message.includes("manual_clients")) {
        return {
          ok: false,
          error:
            "Falta ejecutar la migración 0016 en Supabase para añadir clientas manualmente.",
        };
      }
      return { ok: false, error: error.message };
    }

    revalidatePath("/admin");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Error creando la clienta.",
    };
  }
}

export async function adminUpdateClientProfileAction(input: {
  id: string;
  isManual?: boolean;
  full_name: string;
  email?: string;
  phone: string;
  birth_date: string | null;
  manual_stamp_adjustment?: number;
  notes?: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const cleanName = input.full_name.trim().slice(0, 120);
    const cleanPhone = input.phone.trim().slice(0, 40);
    const cleanBirth =
      input.birth_date && /^\d{4}-\d{2}-\d{2}$/.test(input.birth_date)
        ? input.birth_date
        : null;
    const stampAdj = Math.max(
      -50,
      Math.min(100, Math.round(Number(input.manual_stamp_adjustment) || 0))
    );

    if (!cleanName) {
      return { ok: false, error: "El nombre de la clienta es obligatorio." };
    }

    if (input.isManual) {
      const cleanEmail = (input.email ?? "").trim().toLowerCase().slice(0, 160);
      const { error } = await supabase
        .from("manual_clients")
        .update({
          full_name: cleanName,
          email: cleanEmail,
          phone: cleanPhone,
          birth_date: cleanBirth,
          manual_stamp_adjustment: stampAdj,
          notes: (input.notes ?? "").trim().slice(0, 300),
          updated_at: new Date().toISOString(),
        })
        .eq("id", input.id);

      if (error) return { ok: false, error: error.message };
    } else {
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: cleanName,
          phone: cleanPhone,
          birth_date: cleanBirth,
          manual_stamp_adjustment: stampAdj,
          updated_at: new Date().toISOString(),
        })
        .eq("id", input.id);

      if (error) {
        if (error.message.includes("manual_stamp_adjustment")) {
          const fallback = await supabase
            .from("profiles")
            .update({
              full_name: cleanName,
              phone: cleanPhone,
              birth_date: cleanBirth,
              updated_at: new Date().toISOString(),
            })
            .eq("id", input.id);
          if (fallback.error) return { ok: false, error: fallback.error.message };
        } else {
          return { ok: false, error: error.message };
        }
      }
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error actualizando el perfil de la clienta.",
    };
  }
}

export async function updateLoyaltyConfigAction(
  config: LoyaltyConfig
): Promise<{ ok: true; settings: SiteSettings } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const parsed = loyaltyConfigSchema.safeParse(config);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.error.issues[0]?.message ||
          "Verifica los valores de niveles y sellos antes de guardar.",
      };
    }

    const normalized = resolveLoyaltyConfig(parsed.data);
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("site_settings")
      .update({
        loyalty_config: normalized,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1)
      .select("*")
      .single();

    if (error || !data) {
      if (error?.message?.includes("loyalty_config")) {
        return {
          ok: false,
          error:
            "Falta ejecutar la migración 0016 en Supabase para guardar la configuración del Club de Fidelidad.",
        };
      }
      return {
        ok: false,
        error: error?.message || "No se pudo guardar el programa de fidelidad.",
      };
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true, settings: data as SiteSettings };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error guardando configuración de fidelidad.",
    };
  }
}

export async function updatePaymentKeyAction(input: {
  payment_key_label: string;
  payment_key: string;
  payment_instructions: string;
}): Promise<{ ok: true; settings: SiteSettings } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("site_settings")
      .update({
        payment_key_label:
          input.payment_key_label.trim().slice(0, 60) || "Llave de pago",
        payment_key: input.payment_key.trim().slice(0, 120),
        payment_instructions: input.payment_instructions.trim().slice(0, 260),
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1)
      .select("*")
      .single();

    if (error || !data) {
      if (error?.message?.includes("payment_key")) {
        return {
          ok: false,
          error:
            "Falta ejecutar la migración 0016 en Supabase para guardar la llave de pago.",
        };
      }
      return {
        ok: false,
        error: error?.message || "No se pudo guardar la llave de pago.",
      };
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true, settings: data as SiteSettings };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error actualizando la llave de pago.",
    };
  }
}

export interface SmtpEmailSettingsMeta {
  source: "database" | "env" | "none";
  smtpUser: string;
  smtpHost: string;
  smtpPort: number;
  fromName: string;
  hasPassword: boolean;
  updatedAt: string | null;
  envSmtpUser: string;
  notificationEmail: string;
}

export async function getSmtpEmailSettingsAction(): Promise<
  { ok: true; meta: SmtpEmailSettingsMeta } | { ok: false; error: string }
> {
  try {
    const [, settings] = await Promise.all([
      requireAdmin(),
      getAdminSiteSettings(),
    ]);
    const supabase = await createClient();

    const envUser = process.env.SMTP_USER?.trim() || "";
    const envHasPass = Boolean(process.env.SMTP_PASS?.trim());
    const envHost = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
    const envPort = Number(process.env.SMTP_PORT || 465);

    const { data, error } = await supabase.rpc("get_smtp_config_public_meta");
    const row = !error ? (Array.isArray(data) ? data[0] : data) : null;

    if (row && typeof row.smtp_user === "string" && row.smtp_user.trim()) {
      return {
        ok: true,
        meta: {
          source: "database",
          smtpUser: row.smtp_user.trim(),
          smtpHost: (row.smtp_host || "smtp.gmail.com").trim(),
          smtpPort: Number(row.smtp_port || 465),
          fromName: (row.from_name || settings.brand_name || "AMELIA Studio").trim(),
          hasPassword: Boolean(row.has_password),
          updatedAt: row.updated_at ?? null,
          envSmtpUser: envUser,
          notificationEmail: settings.notification_email || row.smtp_user.trim(),
        },
      };
    }

    return {
      ok: true,
      meta: {
        source: envUser && envHasPass ? "env" : "none",
        smtpUser: envUser,
        smtpHost: envHost,
        smtpPort: envPort,
        fromName: settings.brand_name || "AMELIA Studio",
        hasPassword: envHasPass,
        updatedAt: null,
        envSmtpUser: envUser,
        notificationEmail: settings.notification_email || envUser,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "No se pudo consultar la configuración de correo.",
    };
  }
}

export async function saveSmtpEmailSettingsAction(input: {
  smtpUser: string;
  smtpPass?: string;
  smtpHost?: string;
  smtpPort?: number;
  fromName?: string;
  notificationEmail?: string;
}): Promise<
  | { ok: true; meta: SmtpEmailSettingsMeta; settings: SiteSettings }
  | { ok: false; error: string }
> {
  try {
    const [, currentSettings] = await Promise.all([
      requireAdmin(),
      getAdminSiteSettings(),
    ]);
    const supabase = await createClient();

    const cleanUser = input.smtpUser.trim().toLowerCase();
    if (!cleanUser || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanUser)) {
      return {
        ok: false,
        error: "Ingresa un correo electrónico remitente válido.",
      };
    }

    const cleanNotificationEmail = (
      input.notificationEmail?.trim() || cleanUser
    ).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanNotificationEmail)) {
      return {
        ok: false,
        error: "Ingresa un correo electrónico de alertas válido.",
      };
    }

    const cleanHost = (input.smtpHost?.trim() || "smtp.gmail.com").slice(0, 120);
    const cleanPort = Math.max(
      1,
      Math.min(65535, Math.round(Number(input.smtpPort) || 465))
    );
    const cleanFromName = (
      input.fromName?.trim() ||
      currentSettings.brand_name ||
      "AMELIA Studio"
    ).slice(0, 80);

    const rawPass = (input.smtpPass ?? "").replace(/\s+/g, "").trim();
    const encryptedPass = rawPass ? encryptSmtpPassword(rawPass) : null;

    const { data: rpcData, error: rpcErr } = await supabase.rpc(
      "upsert_smtp_config",
      {
        p_smtp_user: cleanUser,
        p_smtp_pass_encrypted: encryptedPass,
        p_smtp_host: cleanHost,
        p_smtp_port: cleanPort,
        p_from_name: cleanFromName,
      }
    );

    if (rpcErr) {
      if (rpcErr.message.includes("upsert_smtp_config")) {
        return {
          ok: false,
          error:
            "Falta ejecutar la migración 0019 en Supabase para habilitar el guardado del correo SMTP.",
        };
      }
      return { ok: false, error: rpcErr.message };
    }

    // Keep site_settings.notification_email in sync (also updates /privacidad & Reply-To)
    const { data: updatedSettings, error: settingsErr } = await supabase
      .from("site_settings")
      .update({
        notification_email: cleanNotificationEmail,
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1)
      .select("*")
      .single();

    if (settingsErr || !updatedSettings) {
      return {
        ok: false,
        error:
          settingsErr?.message ||
          "Se guardó el remitente SMTP pero no se pudo actualizar el correo de alertas.",
      };
    }

    invalidateSmtpConfigCache();
    revalidatePath("/admin");
    revalidatePath("/privacidad");

    const row = Array.isArray(rpcData) ? rpcData[0] : rpcData;
    return {
      ok: true,
      settings: updatedSettings as SiteSettings,
      meta: {
        source: "database",
        smtpUser: row?.smtp_user ?? cleanUser,
        smtpHost: row?.smtp_host ?? cleanHost,
        smtpPort: Number(row?.smtp_port ?? cleanPort),
        fromName: row?.from_name ?? cleanFromName,
        hasPassword: Boolean(row?.has_password ?? true),
        updatedAt: row?.updated_at ?? new Date().toISOString(),
        envSmtpUser: process.env.SMTP_USER?.trim() || "",
        notificationEmail: cleanNotificationEmail,
      },
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error guardando la configuración de correo.",
    };
  }
}

export async function resetSmtpEmailSettingsAction(): Promise<
  { ok: true } | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();
    const { error } = await supabase.rpc("clear_smtp_config");
    if (error) {
      return { ok: false, error: error.message };
    }
    invalidateSmtpConfigCache();
    revalidatePath("/admin");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error restableciendo la configuración de correo.",
    };
  }
}

export async function sendTestEmailAction(input: {
  toEmail: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const [, settings] = await Promise.all([
      requireAdmin(),
      getAdminSiteSettings(),
    ]);

    const cleanTo = input.toEmail.trim().toLowerCase();
    if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
      return {
        ok: false,
        error: "Ingresa un correo destino válido para la prueba.",
      };
    }

    const res = await sendTestNotificationEmail({
      toEmail: cleanTo,
      brandName: settings.brand_name,
      studioReplyTo: settings.notification_email || undefined,
    });

    if (!res.sent) {
      const reason = res.reason || "Error desconocido de SMTP";
      const friendlyHint =
        reason.includes("535") || reason.toLowerCase().includes("auth")
          ? " (Verifica que la Verificación en 2 pasos esté activa en Gmail y que pegues la Contraseña de Aplicación de 16 letras, no tu contraseña normal)."
          : "";
      return {
        ok: false,
        error: `No se pudo enviar el correo de prueba: ${reason}${friendlyHint}`,
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error enviando el correo de prueba.",
    };
  }
}

export async function adminDeleteClientAction(input: {
  id: string;
  isManual?: boolean;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    if (!input.id) {
      return { ok: false, error: "Identificador de clienta inválido." };
    }

    // For manual clients, direct delete works even before migration 0020
    if (input.isManual) {
      const { error: manualErr } = await supabase
        .from("manual_clients")
        .delete()
        .eq("id", input.id);

      if (manualErr) {
        return {
          ok: false,
          error: manualErr.message || "No se pudo eliminar la clienta manual.",
        };
      }

      revalidatePath("/admin");
      return { ok: true };
    }

    // For registered clients, use atomic SECURITY DEFINER RPC (safe across public & dev)
    const { data, error } = await supabase.rpc("admin_delete_client", {
      p_client_id: input.id,
      p_is_manual: false,
    });

    if (error) {
      if (error.message.includes("admin_delete_client")) {
        return {
          ok: false,
          error:
            "Falta ejecutar la migración 0020 en Supabase para eliminar clientas registradas.",
        };
      }
      return { ok: false, error: error.message };
    }

    if (!data) {
      return {
        ok: false,
        error: "No se encontró la clienta o ya había sido eliminada.",
      };
    }

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Error eliminando la clienta.",
    };
  }
}

// =============================================================================
// INVENTORY & SUPPLIES MANAGEMENT ("Gestión de Insumos")
// =============================================================================

function isInventoryItemLowStock(item: Pick<
  InventoryItem,
  | "reminder_enabled"
  | "tracking_mode"
  | "quantity"
  | "low_stock_threshold"
  | "sealed_containers"
  | "open_container_percent"
  | "low_stock_percent_threshold"
>): boolean {
  if (!item.reminder_enabled) return false;
  if (Number(item.quantity) <= 0) return true;
  if (item.tracking_mode === "volume") {
    const byPercent =
      Number(item.sealed_containers) <= 0 &&
      Number(item.open_container_percent) <=
        Number(item.low_stock_percent_threshold);
    const byQty =
      Number(item.low_stock_threshold) > 0 &&
      Number(item.quantity) <= Number(item.low_stock_threshold);
    return byPercent || byQty;
  }
  return (
    Number(item.low_stock_threshold) > 0 &&
    Number(item.quantity) <= Number(item.low_stock_threshold)
  );
}

function computeVolumeQuantity(
  capacity: number,
  sealedContainers: number,
  openPercent: number
): number {
  const safeCap = Math.max(0.01, capacity);
  const safeSealed = Math.max(0, Math.floor(sealedContainers));
  const safePct = Math.max(0, Math.min(100, Math.round(openPercent)));
  return Number(
    (safeSealed * safeCap + (safeCap * safePct) / 100).toFixed(2)
  );
}

export async function getInventoryDataAction(): Promise<
  | { ok: true; items: InventoryItem[]; movements: InventoryMovement[] }
  | { ok: false; error: string }
> {
  try {
    await requireAdmin();
    const supabase = await createClient();

    const [itemsRes, movsRes] = await Promise.all([
      supabase
        .from("inventory_items")
        .select("*")
        .order("name", { ascending: true }),
      supabase
        .from("inventory_movements")
        .select("*")
        .order("movement_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(60),
    ]);

    if (itemsRes.error) {
      if (itemsRes.error.message.includes("inventory_items")) {
        return {
          ok: false,
          error:
            "Falta ejecutar la migración 0021 en Supabase para activar Gestión de Insumos.",
        };
      }
      return { ok: false, error: itemsRes.error.message };
    }

    const items = (itemsRes.data ?? []) as InventoryItem[];
    const itemById = new Map(items.map((i) => [i.id, i]));
    const movements = ((movsRes.data ?? []) as InventoryMovement[]).map((m) => ({
      ...m,
      item_name: itemById.get(m.item_id)?.name ?? "Insumo",
      item_unit: itemById.get(m.item_id)?.unit ?? "unidades",
    }));

    return { ok: true, items, movements };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error cargando el inventario de insumos.",
    };
  }
}

export interface UpsertInventoryItemInput {
  id?: string;
  name: string;
  category: string;
  photo_url?: string | null;
  tracking_mode: InventoryTrackingMode;
  unit: string;
  quantity: number;
  container_capacity?: number | null;
  sealed_containers?: number;
  open_container_percent?: number;
  unit_cost: number;
  entry_date?: string | null;
  exit_date?: string | null;
  expiration_date?: string | null;
  low_stock_threshold: number;
  low_stock_percent_threshold?: number;
  reminder_enabled: boolean;
  notes?: string;
}

export async function upsertInventoryItemAction(
  input: UpsertInventoryItemInput
): Promise<
  | {
      ok: true;
      item: InventoryItem;
      initialMovement?: InventoryMovement | null;
    }
  | { ok: false; error: string }
> {
  try {
    const { profile } = await requireAdmin();
    const supabase = await createClient();

    const cleanName = input.name.trim().slice(0, 120);
    if (!cleanName) {
      return { ok: false, error: "El nombre del producto es obligatorio." };
    }

    const cleanDate = (v?: string | null) =>
      v && /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : null;

    const cleanPhoto =
      input.photo_url && isSafeLogoUrl(input.photo_url)
        ? input.photo_url.trim()
        : null;

    const trackingMode: InventoryTrackingMode =
      input.tracking_mode === "volume" ? "volume" : "unit";

    let finalQty = Math.max(0, Number(input.quantity) || 0);
    let containerCap: number | null = null;
    let sealedContainers = 0;
    let openPercent = 100;

    if (trackingMode === "volume") {
      containerCap = Math.max(1, Number(input.container_capacity) || 100);
      sealedContainers = Math.max(0, Math.floor(Number(input.sealed_containers) || 0));
      openPercent = Math.max(
        0,
        Math.min(100, Math.round(Number(input.open_container_percent ?? 100)))
      );
      finalQty = computeVolumeQuantity(containerCap, sealedContainers, openPercent);
    }

    const payload = {
      name: cleanName,
      category: (input.category || "General").trim().slice(0, 60) || "General",
      photo_url: cleanPhoto,
      tracking_mode: trackingMode,
      unit: (input.unit || "unidades").trim().slice(0, 30) || "unidades",
      quantity: Number(finalQty.toFixed(2)),
      container_capacity: containerCap,
      sealed_containers: sealedContainers,
      open_container_percent: openPercent,
      unit_cost: Math.max(0, Number(input.unit_cost) || 0),
      entry_date: cleanDate(input.entry_date),
      exit_date: cleanDate(input.exit_date),
      expiration_date: cleanDate(input.expiration_date),
      low_stock_threshold: Math.max(0, Number(input.low_stock_threshold) || 0),
      low_stock_percent_threshold: Math.max(
        0,
        Math.min(100, Math.round(Number(input.low_stock_percent_threshold ?? 50)))
      ),
      reminder_enabled: Boolean(input.reminder_enabled),
      notes: (input.notes ?? "").trim().slice(0, 400),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = input.id
      ? await supabase
          .from("inventory_items")
          .update(payload)
          .eq("id", input.id)
          .select("*")
          .single()
      : await supabase
          .from("inventory_items")
          .insert(payload)
          .select("*")
          .single();

    if (error || !data) {
      if (error?.message?.includes("inventory_items")) {
        return {
          ok: false,
          error:
            "Falta ejecutar la migración 0021 en Supabase para guardar insumos.",
        };
      }
      return {
        ok: false,
        error: error?.message || "No se pudo guardar el insumo.",
      };
    }

    const savedItem = data as InventoryItem;
    let initialMovement: InventoryMovement | null = null;

    // Record initial entry movement on creation if quantity > 0
    if (!input.id && Number(savedItem.quantity) > 0) {
      const movDate =
        savedItem.entry_date || new Date().toISOString().slice(0, 10);
      const { data: movData } = await supabase
        .from("inventory_movements")
        .insert({
          item_id: savedItem.id,
          movement_type: "entry",
          quantity_delta: Number(savedItem.quantity),
          resulting_quantity: Number(savedItem.quantity),
          unit_cost: Number(savedItem.unit_cost) || null,
          movement_date: movDate,
          notes: "Inventario inicial registrado",
          created_by: profile.id,
        })
        .select("*")
        .single();

      if (movData) {
        initialMovement = {
          ...(movData as InventoryMovement),
          item_name: savedItem.name,
          item_unit: savedItem.unit,
        };
      }
    }

    revalidatePath("/admin");
    return { ok: true, item: savedItem, initialMovement };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Error guardando el insumo.",
    };
  }
}

export async function recordInventoryMovementAction(input: {
  itemId: string;
  movementType: InventoryMovementType;
  amount?: number; // units/ml added or removed (for entry/exit)
  containersAdded?: number; // optional sealed containers added on entry in volume mode
  newOpenPercent?: number; // for level_update in volume mode (0-100)
  openNextContainer?: boolean; // decrement sealed_containers by 1 and set open_container_percent = 100
  movementDate?: string; // YYYY-MM-DD
  unitCost?: number | null;
  notes?: string;
}): Promise<
  | {
      ok: true;
      item: InventoryItem;
      movement: InventoryMovement;
      triggeredLowStock: boolean;
    }
  | { ok: false; error: string }
> {
  try {
    const [{ profile }, settings] = await Promise.all([
      requireAdmin(),
      getAdminSiteSettings(),
    ]);
    const supabase = await createClient();

    const { data: existingData, error: fetchErr } = await supabase
      .from("inventory_items")
      .select("*")
      .eq("id", input.itemId)
      .single();

    if (fetchErr || !existingData) {
      return { ok: false, error: "No se encontró el insumo." };
    }

    const existing = existingData as InventoryItem;
    const cleanDate =
      input.movementDate && /^\d{4}-\d{2}-\d{2}$/.test(input.movementDate)
        ? input.movementDate
        : new Date().toISOString().slice(0, 10);

    const prevQty = Number(existing.quantity) || 0;
    let nextQty = prevQty;
    let nextSealed = Number(existing.sealed_containers) || 0;
    let nextOpenPct = Number(existing.open_container_percent ?? 100);
    let delta = 0;
    let movementNotes = (input.notes ?? "").trim().slice(0, 300);

    const cap = Math.max(1, Number(existing.container_capacity) || 100);

    if (input.movementType === "entry") {
      if (
        existing.tracking_mode === "volume" &&
        input.containersAdded &&
        input.containersAdded > 0
      ) {
        const addedContainers = Math.floor(input.containersAdded);
        nextSealed += addedContainers;
        delta = Number((addedContainers * cap).toFixed(2));
        nextQty = computeVolumeQuantity(cap, nextSealed, nextOpenPct);
        if (!movementNotes) {
          movementNotes = `Entrada de ${addedContainers} envase(s) cerrado(s) de ${cap} ${existing.unit}`;
        }
      } else {
        const addAmt = Math.max(0, Number(input.amount) || 0);
        if (addAmt <= 0) {
          return {
            ok: false,
            error: "Ingresa una cantidad mayor a 0 para registrar la entrada.",
          };
        }
        delta = Number(addAmt.toFixed(2));
        nextQty = Number((prevQty + delta).toFixed(2));
        if (existing.tracking_mode === "volume") {
          nextSealed = Math.floor(nextQty / cap);
          const rem = nextQty - nextSealed * cap;
          if (rem === 0 && nextSealed > 0) {
            nextSealed -= 1;
            nextOpenPct = 100;
          } else {
            nextOpenPct = Math.min(100, Math.round((rem / cap) * 100));
          }
        }
      }
    } else if (input.movementType === "exit") {
      const subAmt = Math.max(0, Number(input.amount) || 0);
      if (subAmt <= 0) {
        return {
          ok: false,
          error: "Ingresa una cantidad mayor a 0 para registrar la salida.",
        };
      }
      delta = -Number(Math.min(prevQty, subAmt).toFixed(2));
      nextQty = Number(Math.max(0, prevQty - subAmt).toFixed(2));
      if (existing.tracking_mode === "volume") {
        if (nextQty <= 0) {
          nextSealed = 0;
          nextOpenPct = 0;
        } else {
          nextSealed = Math.floor(nextQty / cap);
          const rem = nextQty - nextSealed * cap;
          if (rem === 0 && nextSealed > 0) {
            nextSealed -= 1;
            nextOpenPct = 100;
          } else {
            nextOpenPct = Math.min(100, Math.round((rem / cap) * 100));
          }
        }
      }
    } else {
      // level_update (high-volume visual % check or opening next sealed container)
      if (input.openNextContainer) {
        if (nextSealed <= 0) {
          return {
            ok: false,
            error: "No tienes envases cerrados en reserva para abrir.",
          };
        }
        nextSealed -= 1;
        nextOpenPct = 100;
        nextQty = computeVolumeQuantity(cap, nextSealed, nextOpenPct);
        delta = Number((nextQty - prevQty).toFixed(2));
        if (!movementNotes) {
          movementNotes = `Se abrió un envase de reserva (quedan ${nextSealed} cerrado(s))`;
        }
      } else {
        nextOpenPct = Math.max(
          0,
          Math.min(100, Math.round(Number(input.newOpenPercent ?? nextOpenPct)))
        );
        nextQty = computeVolumeQuantity(cap, nextSealed, nextOpenPct);
        delta = Number((nextQty - prevQty).toFixed(2));
        if (!movementNotes) {
          movementNotes = `Nivel del envase en uso actualizado a ${nextOpenPct}%`;
        }
      }
    }

    const itemPatch: Record<string, unknown> = {
      quantity: nextQty,
      sealed_containers: nextSealed,
      open_container_percent: nextOpenPct,
      updated_at: new Date().toISOString(),
    };

    if (input.movementType === "entry") {
      itemPatch.entry_date = cleanDate;
      if (input.unitCost !== undefined && input.unitCost !== null && Number(input.unitCost) >= 0) {
        itemPatch.unit_cost = Number(input.unitCost);
      }
    } else if (input.movementType === "exit" || delta < 0) {
      itemPatch.exit_date = cleanDate;
    }

    const { data: updatedData, error: updErr } = await supabase
      .from("inventory_items")
      .update(itemPatch)
      .eq("id", existing.id)
      .select("*")
      .single();

    if (updErr || !updatedData) {
      return {
        ok: false,
        error: updErr?.message || "No se pudo actualizar el inventario.",
      };
    }

    const updatedItem = updatedData as InventoryItem;

    const { data: movData, error: movErr } = await supabase
      .from("inventory_movements")
      .insert({
        item_id: existing.id,
        movement_type: input.movementType,
        quantity_delta: delta,
        resulting_quantity: nextQty,
        unit_cost:
          input.unitCost !== undefined && input.unitCost !== null
            ? Math.max(0, Number(input.unitCost))
            : null,
        movement_date: cleanDate,
        notes: movementNotes,
        created_by: profile.id,
      })
      .select("*")
      .single();

    if (movErr || !movData) {
      return {
        ok: false,
        error:
          movErr?.message || "Se actualizó el stock pero falló el historial.",
      };
    }

    const wasLow = isInventoryItemLowStock(existing);
    const isNowLow = isInventoryItemLowStock(updatedItem);
    const triggeredLowStock = isNowLow && (!wasLow || nextQty === 0);

    if (triggeredLowStock) {
      const qtySummary =
        updatedItem.tracking_mode === "volume"
          ? `${updatedItem.open_container_percent}% en envase abierto (${updatedItem.quantity} ${updatedItem.unit})`
          : `${updatedItem.quantity} ${updatedItem.unit}`;

      await sendPushToAdmins(
        {
          title: `📦 Stock bajo · ${settings.brand_name}`,
          body: `${updatedItem.name} está por agotarse: quedan ${qtySummary}.`,
          url: "/admin",
          tag: `low-stock-${updatedItem.id}`,
        },
        supabase
      );
    }

    revalidatePath("/admin");
    return {
      ok: true,
      item: updatedItem,
      movement: {
        ...(movData as InventoryMovement),
        item_name: updatedItem.name,
        item_unit: updatedItem.unit,
      },
      triggeredLowStock,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error registrando movimiento de inventario.",
    };
  }
}

export async function deleteInventoryItemAction(
  id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await requireAdmin();
    const supabase = await createClient();
    const { error } = await supabase
      .from("inventory_items")
      .delete()
      .eq("id", id);

    if (error) return { ok: false, error: error.message };
    revalidatePath("/admin");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Error eliminando el insumo.",
    };
  }
}

export async function sendInventoryAlertsEmailAction(): Promise<
  { ok: true; count: number } | { ok: false; error: string }
> {
  try {
    const [, settings] = await Promise.all([
      requireAdmin(),
      getAdminSiteSettings(),
    ]);
    const supabase = await createClient();

    const recipient = settings.notification_email?.trim();
    if (!recipient) {
      return {
        ok: false,
        error:
          "Configura primero tu correo de alertas en Marca y Tema → Correo de Notificaciones.",
      };
    }

    const { data, error } = await supabase
      .from("inventory_items")
      .select("*")
      .order("name", { ascending: true });

    if (error) return { ok: false, error: error.message };

    const items = (data ?? []) as InventoryItem[];
    const todayISO = new Date().toISOString().slice(0, 10);
    const soonISO = addDaysToISO(todayISO, 30);

    const lowStockItems = items
      .filter((i) => isInventoryItemLowStock(i))
      .map((i) => ({
        name: i.name,
        quantityLabel:
          i.tracking_mode === "volume"
            ? `${i.quantity} ${i.unit} (${i.open_container_percent}% abierto · ${i.sealed_containers} cerrado(s))`
            : `${i.quantity} ${i.unit}`,
        statusLabel: Number(i.quantity) <= 0 ? "Agotado" : "Stock bajo",
      }));

    const expiringItems = items
      .filter(
        (i) =>
          i.expiration_date && i.expiration_date <= soonISO
      )
      .map((i) => ({
        name: i.name,
        expirationDate: i.expiration_date!,
        isExpired: i.expiration_date! < todayISO,
      }));

    const total = lowStockItems.length + expiringItems.length;
    if (total === 0) {
      return {
        ok: false,
        error:
          "¡Todo al día! No tienes insumos por agotarse ni próximos a vencer en los próximos 30 días.",
      };
    }

    const res = await sendInventoryLowStockEmail({
      toEmail: recipient,
      brandName: settings.brand_name,
      lowStockItems,
      expiringItems,
    });

    if (!res.sent) {
      return {
        ok: false,
        error: `No se pudo enviar el correo de alerta: ${res.reason || "error SMTP"}`,
      };
    }

    return { ok: true, count: total };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error enviando recordatorio de stock.",
    };
  }
}
