"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUserAndProfile, getSiteSettings } from "@/lib/queries";
import {
  sendAdminBookingCancelledEmail,
  sendClientBookingCancelledEmail,
  sendClientBookingConfirmedEmail,
} from "@/lib/email";
import { dispatchDueReminders, type DispatchRemindersResult } from "@/lib/reminders";
import type {
  Appointment,
  AppointmentAddon,
  AppointmentStatus,
  BlockedDate,
  Service,
  ServiceCategory,
  SiteSettings,
  ThemePresetId,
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
      const settings = await getSiteSettings();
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
        await sendClientBookingConfirmedEmail(baseDetails);
      } else if (status === "cancelled") {
        const cancelPayload = {
          ...baseDetails,
          toEmail: settings.notification_email,
          cancelledBy: "admin" as const,
        };
        await Promise.all([
          sendClientBookingCancelledEmail(cancelPayload),
          sendAdminBookingCancelledEmail(cancelPayload),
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

export async function addBlockedDateRangeAction(
  startDate: string,
  endDate: string,
  reason: string
): Promise<{ ok: true; added: BlockedDate[] } | { ok: false; error: string }> {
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
          .update({ reason: reason.trim() || "Vacaciones / Sin servicio" })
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

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true, added };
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
  reason: string
): Promise<{ ok: true; added: BlockedDate } | { ok: false; error: string }> {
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

    revalidatePath("/admin");
    revalidatePath("/reservar");
    return { ok: true, added: data as BlockedDate };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error bloqueando horario.",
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
        updated_at: new Date().toISOString(),
      })
      .eq("id", 1)
      .select("*")
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: error?.message || "No se pudo guardar el horario y recordatorios.",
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

export interface UpdateSiteSettingsInput {
  brand_name: string;
  brand_tagline: string;
  logo_url: string;
  theme_preset: ThemePresetId;
  custom_primary: string | null;
  custom_accent: string | null;
  custom_background: string | null;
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

    const payload = {
      brand_name: input.brand_name.trim() || "AMELIA",
      brand_tagline: input.brand_tagline.trim(),
      logo_url: input.logo_url.trim() || "/amelia-logo.jpg",
      theme_preset: input.theme_preset,
      custom_primary: input.custom_primary?.trim() || null,
      custom_accent: input.custom_accent?.trim() || null,
      custom_background: input.custom_background?.trim() || null,
      currency_code: input.currency_code || "COP",
      currency_locale: input.currency_locale || "es-CO",
      notification_email: input.notification_email.trim() || "yosisgamarra@gmail.com",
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
    return { ok: true, settings: data as SiteSettings };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Error guardando marca y tema.",
    };
  }
}
