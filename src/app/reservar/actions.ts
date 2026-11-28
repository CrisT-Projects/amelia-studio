"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile, getSiteSettings } from "@/lib/queries";
import {
  addDaysToISO,
  getHoursUntilSlot,
  getNowInTimezone,
  minutesToTime,
  timeToMinutes,
} from "@/lib/availability";
import {
  sendAdminBookingCancelledEmail,
  sendClientBookingCancelledEmail,
  sendClientBookingPendingEmail,
  sendNewAppointmentNotification,
} from "@/lib/email";
import type { Appointment, AppointmentAddon, Service } from "@/lib/types";

export interface CreateAppointmentInput {
  mainServiceId: string;
  addons: { id: string; quantity: number }[];
  appointmentDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM or HH:MM:SS
  notes?: string;
}

export async function createAppointmentAction(
  input: CreateAppointmentInput
): Promise<
  | { ok: true; appointment: Appointment; emailSent: boolean }
  | { ok: false; error: string }
> {
  try {
    const [{ user, profile }, settings] = await Promise.all([
      getCurrentUserAndProfile(),
      getSiteSettings(),
    ]);

    if (!user || !profile) {
      return { ok: false, error: "Tu sesión expiró. Por favor inicia sesión de nuevo." };
    }

    const supabase = await createClient();

    // Verify requested services directly against DB so pricing and duration are authoritative
    const requestedIds = [
      input.mainServiceId,
      ...input.addons.filter((a) => a.quantity > 0).map((a) => a.id),
    ];

    const { data: servicesData, error: servicesError } = await supabase
      .from("services")
      .select("*")
      .in("id", requestedIds)
      .eq("is_active", true);

    if (servicesError || !servicesData) {
      return { ok: false, error: "No pudimos validar los servicios seleccionados." };
    }

    const servicesMap = new Map<string, Service>(
      (servicesData as Service[]).map((s) => [s.id, s])
    );

    const mainService = servicesMap.get(input.mainServiceId);
    if (!mainService || mainService.category !== "main") {
      return { ok: false, error: "El servicio principal seleccionado ya no está disponible." };
    }

    const resolvedAddons: AppointmentAddon[] = [];
    let addonsDuration = 0;
    let addonsPrice = 0;

    for (const reqAddon of input.addons) {
      if (reqAddon.quantity <= 0) continue;
      const service = servicesMap.get(reqAddon.id);
      if (!service || service.category !== "addon") continue;

      const qty = service.allow_quantity
        ? Math.min(20, Math.max(1, Math.floor(reqAddon.quantity)))
        : 1;

      resolvedAddons.push({
        id: service.id,
        name: service.name,
        quantity: qty,
        unit_price: Number(service.price),
        unit_duration: service.duration_minutes,
      });

      addonsDuration += service.duration_minutes * qty;
      addonsPrice += Number(service.price) * qty;
    }

    const totalDurationMinutes = mainService.duration_minutes + addonsDuration;
    const totalPrice = Number(mainService.price) + addonsPrice;

    const startMin = timeToMinutes(input.startTime);
    const endMin = startMin + totalDurationMinutes;
    const workStartMin = timeToMinutes(settings.work_start_time);
    const workEndMin = timeToMinutes(settings.work_end_time);

    if (startMin < workStartMin || endMin > workEndMin) {
      return {
        ok: false,
        error: "El horario elegido excede el horario laboral del estudio.",
      };
    }

    const normalizedStart = minutesToTime(startMin);
    const normalizedEnd = minutesToTime(endMin);

    // Enforce min/max advance notice window for clients (admins bypass these limits)
    if (profile.role !== "admin") {
      const tz = settings.studio_timezone || "America/Bogota";
      const minHours = Math.max(0, Number(settings.min_booking_notice_hours ?? 2));
      const maxDays = Math.max(1, Number(settings.max_booking_advance_days ?? 30));

      const hoursUntil = getHoursUntilSlot(
        input.appointmentDate,
        normalizedStart,
        tz
      );
      if (hoursUntil < minHours) {
        return {
          ok: false,
          error:
            minHours === 0
              ? "No es posible agendar en un horario que ya pasó."
              : `Las citas deben agendarse con al menos ${minHours} ${
                  minHours === 1 ? "hora" : "horas"
                } de antelación.`,
        };
      }

      const nowTz = getNowInTimezone(tz);
      const maxAllowedDate = addDaysToISO(nowTz.isoDate, maxDays);
      if (input.appointmentDate > maxAllowedDate) {
        return {
          ok: false,
          error: `Solo se permite agendar hasta con ${maxDays} días de anticipación.`,
        };
      }
    }

    const { data: inserted, error: insertError } = await supabase
      .from("appointments")
      .insert({
        client_id: profile.id,
        client_name: profile.full_name || profile.email,
        client_email: profile.email,
        main_service_id: mainService.id,
        main_service_name: mainService.name,
        main_service_price: Number(mainService.price),
        main_service_duration: mainService.duration_minutes,
        addons: resolvedAddons,
        appointment_date: input.appointmentDate,
        start_time: normalizedStart,
        end_time: normalizedEnd,
        total_duration_minutes: totalDurationMinutes,
        total_price: totalPrice,
        status: "pending",
        notes: (input.notes ?? "").trim().slice(0, 500),
      })
      .select("*")
      .single();

    if (insertError || !inserted) {
      return {
        ok: false,
        error:
          insertError?.message ||
          "No fue posible completar la reserva. Intenta elegir otro horario.",
      };
    }

    // Trigger automated alert email to studio admin + pending receipt email to client
    const sharedDetails = {
      brandName: settings.brand_name,
      clientName: profile.full_name || profile.email,
      clientEmail: profile.email,
      appointmentDate: input.appointmentDate,
      startTime: normalizedStart,
      endTime: normalizedEnd,
      mainServiceName: mainService.name,
      mainServicePrice: Number(mainService.price),
      mainServiceDuration: mainService.duration_minutes,
      addons: resolvedAddons,
      totalDurationMinutes,
      totalPrice,
      currencyCode: settings.currency_code,
      currencyLocale: settings.currency_locale,
      notes: input.notes,
    };

    const [adminEmailResult] = await Promise.all([
      sendNewAppointmentNotification({
        ...sharedDetails,
        toEmail: settings.notification_email,
      }),
      sendClientBookingPendingEmail({
        ...sharedDetails,
        studioReplyTo: settings.notification_email,
      }),
    ]);

    revalidatePath("/reservar");
    revalidatePath("/admin");

    return {
      ok: true,
      appointment: inserted as Appointment,
      emailSent: adminEmailResult.sent,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Ocurrió un error inesperado al agendar tu cita.",
    };
  }
}

export async function cancelOwnAppointmentAction(
  appointmentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [{ user }, settings] = await Promise.all([
    getCurrentUserAndProfile(),
    getSiteSettings(),
  ]);
  if (!user) {
    return { ok: false, error: "Debes iniciar sesión." };
  }

  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("appointments")
    .select("status")
    .eq("id", appointmentId)
    .eq("client_id", user.id)
    .maybeSingle();

  const { data: updated, error } = await supabase
    .from("appointments")
    .update({ status: "cancelled" })
    .eq("id", appointmentId)
    .eq("client_id", user.id)
    .select("*")
    .single();

  if (error || !updated) {
    return { ok: false, error: error?.message || "No se pudo cancelar la cita." };
  }

  if (existing?.status !== "cancelled") {
    const appt = updated as Appointment;
    const cancelPayload = {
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
      toEmail: settings.notification_email,
      studioReplyTo: settings.notification_email,
      cancelledBy: "client" as const,
    };

    await Promise.all([
      sendClientBookingCancelledEmail(cancelPayload),
      sendAdminBookingCancelledEmail(cancelPayload),
    ]);
  }

  revalidatePath("/reservar");
  revalidatePath("/admin");
  return { ok: true };
}
