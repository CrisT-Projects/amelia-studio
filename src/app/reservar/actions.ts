"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  getCurrentUserAndProfile,
  getServerNotificationEmail,
  getSiteSettings,
} from "@/lib/queries";
import {
  clientBookingSchema,
  clientModifyBookingSchema,
} from "@/lib/validation";
import {
  addDaysToISO,
  formatDateSpanish,
  formatTime12h,
  getHoursUntilSlot,
  getNowInTimezone,
  minutesToTime,
  timeToMinutes,
} from "@/lib/availability";
import { formatCurrency, formatDuration } from "@/lib/themes";
import { formatMainServicesSummary } from "@/lib/service-sort";
import { getColombianHoliday } from "@/lib/colombian-holidays";
import {
  computeBirthdayTierDiscount,
  computeClientLoyaltySummary,
  computeStampRewardDiscount,
  resolveLoyaltyConfig,
} from "@/lib/loyalty";
import {
  sendAdminBookingCancelledEmail,
  sendAppointmentModifiedAdminEmail,
  sendAppointmentModifiedClientEmail,
  sendClientBookingCancelledEmail,
  sendClientBookingPendingEmail,
  sendNewAppointmentNotification,
  sendPromotionalAnnouncementEmail,
  type AppointmentChangeItem,
} from "@/lib/email";
import { sendPushToAdmins } from "@/lib/push";
import type {
  Appointment,
  AppointmentAddon,
  Promotion,
  Service,
} from "@/lib/types";

export interface CreateAppointmentInput {
  mainServiceId?: string;
  mainServices?: { id: string; quantity: number }[];
  addons: { id: string; quantity: number }[];
  appointmentDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM or HH:MM:SS
  notes?: string;
  promoCode?: string;
}

export interface UpdateOwnAppointmentInput extends CreateAppointmentInput {
  appointmentId: string;
}

async function resolvePromoForClient(params: {
  supabase: Awaited<ReturnType<typeof createClient>>;
  clientId?: string;
  profile?: import("@/lib/types").Profile;
  settings?: import("@/lib/types").SiteSettings;
  rawCode?: string;
  subtotal: number;
  selectedServiceIds?: string[];
  birthDate?: string | null;
  todayISO: string;
  currencyCode: string;
  currencyLocale: string;
}): Promise<
  | {
      ok: true;
      promo: Promotion | null;
      appliedCode: string | null;
      discountAmount: number;
      label: string;
      title: string;
    }
  | { ok: false; error: string }
> {
  const cleanCode = (params.rawCode ?? "").trim().toUpperCase();
  if (!cleanCode) {
    return {
      ok: true,
      promo: null,
      appliedCode: null,
      discountAmount: 0,
      label: "",
      title: "",
    };
  }

  // Personal Club AMELIA codes: CLUB-CUMPLE (tiered birthday) & CLUB-SELLOS (stamp reward)
  if (
    (cleanCode === "CLUB-CUMPLE" || cleanCode === "CLUB-SELLOS") &&
    params.clientId &&
    params.profile &&
    params.settings
  ) {
    const loyaltyCfg = resolveLoyaltyConfig(params.settings.loyalty_config);
    const [apptsRes, servicesRes] = await Promise.all([
      params.supabase
        .from("appointments")
        .select("status, appointment_date, promo_code")
        .eq("client_id", params.clientId),
      params.supabase.from("services").select("*").eq("is_active", true),
    ]);

    const summary = computeClientLoyaltySummary({
      appointments: (apptsRes.data ?? []) as Pick<
        Appointment,
        "status" | "appointment_date" | "promo_code"
      >[],
      profile: params.profile,
      config: loyaltyCfg,
      services: (servicesRes.data ?? []) as Service[],
      todayISO: params.todayISO,
      currencyCode: params.currencyCode,
      currencyLocale: params.currencyLocale,
    });

    if (cleanCode === "CLUB-CUMPLE") {
      if (!loyaltyCfg.birthdayEnabled) {
        return {
          ok: false,
          error: "El programa de cumpleaños no está activo en este momento.",
        };
      }
      if (!params.profile.birth_date) {
        return {
          ok: false,
          error: "Registra tu fecha de cumpleaños en Mi Perfil para usar este beneficio.",
        };
      }
      if (!summary.isBirthdayMonth) {
        return {
          ok: false,
          error: "Este beneficio solo está disponible durante tu mes de cumpleaños.",
        };
      }
      if (summary.birthdayAlreadyRedeemedThisYear) {
        return {
          ok: false,
          error: "Ya usaste tu descuento de cumpleaños este año.",
        };
      }
      if (!summary.currentBirthdayTier || summary.currentBirthdayTier.discountValue <= 0) {
        return {
          ok: false,
          error:
            "Tu nivel actual aún no tiene descuento de cumpleaños. Completa más citas para subir de nivel.",
        };
      }

      const discountAmount = computeBirthdayTierDiscount(
        summary.currentBirthdayTier,
        params.subtotal
      );
      const label =
        summary.currentBirthdayTier.discountType === "percentage"
          ? `${summary.currentBirthdayTier.discountValue}% (${summary.currentBirthdayTier.name})`
          : `${formatCurrency(
              summary.currentBirthdayTier.discountValue,
              params.currencyCode,
              params.currencyLocale
            )} (${summary.currentBirthdayTier.name})`;

      return {
        ok: true,
        promo: null,
        appliedCode: "CLUB-CUMPLE",
        discountAmount,
        label,
        title: `Cumpleaños Nivel ${summary.currentBirthdayTier.name}`,
      };
    }

    if (cleanCode === "CLUB-SELLOS") {
      if (!loyaltyCfg.stampsEnabled) {
        return {
          ok: false,
          error: "La tarjeta de sellos no está activa en este momento.",
        };
      }
      if (!summary.hasUnlockedStampReward) {
        return {
          ok: false,
          error: `Te faltan ${summary.stampsRemaining} sellos para desbloquear tu premio.`,
        };
      }

      const calc = computeStampRewardDiscount({
        config: loyaltyCfg,
        rewardService: summary.rewardService,
        subtotal: params.subtotal,
        selectedServiceIds: params.selectedServiceIds ?? [],
      });

      if (!calc.ok) {
        return {
          ok: false,
          error: calc.error || "No se pudo aplicar el premio de sellos.",
        };
      }

      return {
        ok: true,
        promo: null,
        appliedCode: "CLUB-SELLOS",
        discountAmount: calc.discountAmount,
        label: summary.rewardLabel,
        title: `🎁 Premio Fidelidad: ${loyaltyCfg.rewardTitle}`,
      };
    }
  }

  const { data, error } = await params.supabase
    .from("promotions")
    .select("*")
    .eq("code", cleanCode)
    .eq("is_active", true)
    .maybeSingle();

  if (error || !data) {
    return {
      ok: false,
      error: "El código de bono o promoción no es válido o ya no está activo.",
    };
  }

  const promo = data as Promotion;

  if (promo.valid_from && params.todayISO < promo.valid_from) {
    return {
      ok: false,
      error: `Este código estará vigente a partir del ${promo.valid_from}.`,
    };
  }
  if (promo.valid_until && params.todayISO > promo.valid_until) {
    return {
      ok: false,
      error: `Este código venció el ${promo.valid_until}.`,
    };
  }
  if (promo.max_uses !== null && promo.uses_count >= promo.max_uses) {
    return {
      ok: false,
      error: "Este código ya alcanzó el límite máximo de usos.",
    };
  }

  if (promo.is_birthday_promo) {
    if (!params.birthDate) {
      return {
        ok: false,
        error:
          "Agrega tu fecha de cumpleaños en tu perfil para usar el bono de cumpleaños.",
      };
    }
    const birthMonth = Number(params.birthDate.split("-")[1]);
    const currentMonth = Number(params.todayISO.split("-")[1]);
    if (birthMonth !== currentMonth) {
      return {
        ok: false,
        error: "Este bono de cumpleaños solo es válido durante tu mes de cumpleaños.",
      };
    }
  }

  const discountVal = Number(promo.discount_value) || 0;
  const rawDiscount =
    promo.discount_type === "percentage"
      ? Math.round((params.subtotal * Math.min(100, discountVal)) / 100)
      : Math.round(discountVal);
  const discountAmount = Math.max(0, Math.min(params.subtotal, rawDiscount));

  const label =
    promo.discount_type === "percentage"
      ? `${discountVal}% de descuento`
      : `${formatCurrency(
          discountVal,
          params.currencyCode,
          params.currencyLocale
        )} de descuento`;

  return {
    ok: true,
    promo,
    appliedCode: promo.code,
    discountAmount,
    label,
    title: promo.title,
  };
}

export async function validatePromoCodeAction(
  code: string,
  subtotal: number,
  selectedServiceIds?: string[]
): Promise<
  | {
      ok: true;
      code: string;
      title: string;
      discountAmount: number;
      discountLabel: string;
    }
  | { ok: false; error: string }
> {
  try {
    const [{ user, profile }, settings] = await Promise.all([
      getCurrentUserAndProfile(),
      getSiteSettings(),
    ]);
    if (!user || !profile) {
      return { ok: false, error: "Debes iniciar sesión." };
    }

    const supabase = await createClient();
    const tz = settings.studio_timezone || "America/Bogota";
    const todayISO = getNowInTimezone(tz).isoDate;

    const result = await resolvePromoForClient({
      supabase,
      clientId: profile.id,
      profile,
      settings,
      rawCode: code,
      subtotal: Math.max(0, Number(subtotal) || 0),
      selectedServiceIds: selectedServiceIds ?? [],
      birthDate: profile.birth_date,
      todayISO,
      currencyCode: settings.currency_code,
      currencyLocale: settings.currency_locale,
    });

    if (!result.ok) return result;
    if (!result.appliedCode) {
      return { ok: false, error: "Escribe un código para validarlo." };
    }

    return {
      ok: true,
      code: result.appliedCode,
      title: result.title,
      discountAmount: result.discountAmount,
      discountLabel: result.label,
    };
  } catch {
    return { ok: false, error: "No se pudo validar el código." };
  }
}

export async function createAppointmentAction(
  input: CreateAppointmentInput
): Promise<
  | { ok: true; appointment: Appointment; emailSent: boolean }
  | { ok: false; error: string }
> {
  try {
    const parsedInput = clientBookingSchema.safeParse(input);
    if (!parsedInput.success) {
      return {
        ok: false,
        error:
          parsedInput.error.issues[0]?.message ||
          "Datos de reserva inválidos. Verifica los campos e intenta de nuevo.",
      };
    }

    const [{ user, profile }, settings, studioNotificationEmail] =
      await Promise.all([
        getCurrentUserAndProfile(),
        getSiteSettings(),
        getServerNotificationEmail(),
      ]);

    if (!user || !profile) {
      return {
        ok: false,
        error: "Tu sesión expiró. Por favor inicia sesión de nuevo.",
      };
    }

    const supabase = await createClient();

    const requestedMain =
      Array.isArray(input.mainServices) && input.mainServices.length > 0
        ? input.mainServices.filter((m) => m.quantity > 0)
        : input.mainServiceId
        ? [{ id: input.mainServiceId, quantity: 1 }]
        : [];

    if (requestedMain.length === 0) {
      return {
        ok: false,
        error: "Selecciona al menos un servicio principal para agendar.",
      };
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
      .in("id", requestedIds)
      .eq("is_active", true);

    if (servicesError || !servicesData) {
      return {
        ok: false,
        error: "No pudimos validar los servicios seleccionados.",
      };
    }

    const servicesMap = new Map<string, Service>(
      (servicesData as Service[]).map((s) => [s.id, s])
    );

    const resolvedMainServices: AppointmentAddon[] = [];
    let mainDuration = 0;
    let mainPrice = 0;

    for (const reqMain of requestedMain) {
      const service = servicesMap.get(reqMain.id);
      if (!service || service.category !== "main") continue;
      const qty = Math.min(10, Math.max(1, Math.floor(reqMain.quantity)));
      resolvedMainServices.push({
        id: service.id,
        name: service.name,
        quantity: qty,
        unit_price: Number(service.price),
        unit_duration: service.duration_minutes,
      });
      mainDuration += service.duration_minutes * qty;
      mainPrice += Number(service.price) * qty;
    }

    if (resolvedMainServices.length === 0) {
      return {
        ok: false,
        error: "Los servicios seleccionados ya no están disponibles.",
      };
    }

    const resolvedAddons: AppointmentAddon[] = [];
    let addonsDuration = 0;
    let addonsPrice = 0;

    for (const reqAddon of input.addons) {
      if (reqAddon.quantity <= 0) continue;
      const service = servicesMap.get(reqAddon.id);
      if (!service || service.category !== "addon") continue;

      const qty = Math.min(20, Math.max(1, Math.floor(reqAddon.quantity)));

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

    const totalDurationMinutes = mainDuration + addonsDuration;
    const subtotalPrice = mainPrice + addonsPrice;
    const summaryMainName = formatMainServicesSummary(resolvedMainServices);

    const tz = settings.studio_timezone || "America/Bogota";
    const todayISO = getNowInTimezone(tz).isoDate;

    // Optional promo or Club AMELIA reward validation
    const promoResult = await resolvePromoForClient({
      supabase,
      clientId: profile.id,
      profile,
      settings,
      rawCode: input.promoCode,
      subtotal: subtotalPrice,
      selectedServiceIds: requestedIds,
      birthDate: profile.birth_date,
      todayISO,
      currencyCode: settings.currency_code,
      currencyLocale: settings.currency_locale,
    });
    if (!promoResult.ok) {
      return { ok: false, error: promoResult.error };
    }

    const discountAmount = promoResult.discountAmount;
    const totalPrice = Math.max(0, subtotalPrice - discountAmount);

    const startMin = timeToMinutes(input.startTime);
    const endMin = startMin + totalDurationMinutes;
    const workStartMin = timeToMinutes(settings.work_start_time);
    const workEndMin = timeToMinutes(settings.work_end_time);

    if (startMin < workStartMin || endMin > workEndMin) {
      return {
        ok: false,
        error:
          "El horario elegido no tiene suficiente tiempo continuo dentro del horario laboral del estudio.",
      };
    }

    const normalizedStart = minutesToTime(startMin);
    const normalizedEnd = minutesToTime(endMin);

    // Always enforce min/max advance notice window on the client booking panel (/reservar).
    // Admins book without notice limits via the dedicated "+ Nueva cita" modal in /admin.
    const minHours = Math.max(
      0,
      Number(settings.min_booking_notice_hours ?? 2)
    );
    const maxDays = Math.max(
      1,
      Number(settings.max_booking_advance_days ?? 30)
    );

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

    const maxAllowedDate = addDaysToISO(todayISO, maxDays);
    if (input.appointmentDate > maxAllowedDate) {
      return {
        ok: false,
        error: `Solo se permite agendar hasta con ${maxDays} días de anticipación.`,
      };
    }

    const holiday = getColombianHoliday(input.appointmentDate);
    if (holiday) {
      return {
        ok: false,
        error: `El ${formatDateSpanish(input.appointmentDate)} es día festivo en Colombia (${holiday.name}). Por favor elige otra fecha disponible.`,
      };
    }

    const { data: inserted, error: insertError } = await supabase
      .from("appointments")
      .insert({
        client_id: profile.id,
        client_name: profile.full_name || profile.email,
        client_email: profile.email,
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
        promo_code: promoResult.appliedCode,
        discount_amount: discountAmount,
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

    if (
      promoResult.appliedCode === "CLUB-CUMPLE" ||
      promoResult.appliedCode === "CLUB-SELLOS"
    ) {
      await supabase
        .from("loyalty_redemptions")
        .insert({
          client_id: profile.id,
          reward_type:
            promoResult.appliedCode === "CLUB-CUMPLE"
              ? "birthday_tier"
              : "stamp_reward",
          appointment_id: inserted.id,
          cycle_key: todayISO.slice(0, 4),
          discount_amount: discountAmount,
        })
        .then(() => {});
    }

    const sharedDetails = {
      brandName: settings.brand_name,
      clientName: profile.full_name || profile.email,
      clientEmail: profile.email,
      appointmentDate: input.appointmentDate,
      startTime: normalizedStart,
      endTime: normalizedEnd,
      mainServiceName: summaryMainName,
      mainServicePrice: mainPrice,
      mainServiceDuration: mainDuration,
      addons: resolvedAddons,
      totalDurationMinutes,
      totalPrice,
      currencyCode: settings.currency_code,
      currencyLocale: settings.currency_locale,
      notes: promoResult.appliedCode
        ? `${(input.notes ?? "").trim()}${
            input.notes?.trim() ? " · " : ""
          }Beneficio aplicado: ${promoResult.appliedCode}${
            promoResult.title ? ` (${promoResult.title})` : ""
          } (-${formatCurrency(
            discountAmount,
            settings.currency_code,
            settings.currency_locale
          )})`
        : input.notes,
    };

    const [adminEmailResult] = await Promise.all([
      sendNewAppointmentNotification({
        ...sharedDetails,
        toEmail: studioNotificationEmail,
      }),
      sendClientBookingPendingEmail({
        ...sharedDetails,
        studioReplyTo: studioNotificationEmail,
      }),
      sendPushToAdmins({
        title: `✨ Nueva solicitud de cita`,
        body: `${profile.full_name || profile.email} · ${formatDateSpanish(
          input.appointmentDate
        )} (${formatTime12h(normalizedStart)}) · ${summaryMainName}`,
        url: "/admin",
        tag: `new-booking-${inserted.id}`,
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

/**
 * Allows a client to modify their own upcoming pending or confirmed appointment.
 * Enforces the same min/max advance notice rules, resets status to "pending",
 * and sends a diff email to the admin + re-confirmation receipt to the client.
 */
export async function updateOwnAppointmentAction(
  input: UpdateOwnAppointmentInput
): Promise<
  { ok: true; appointment: Appointment } | { ok: false; error: string }
> {
  try {
    const parsedInput = clientModifyBookingSchema.safeParse(input);
    if (!parsedInput.success) {
      return {
        ok: false,
        error:
          parsedInput.error.issues[0]?.message ||
          "Datos de modificación inválidos.",
      };
    }

    const [{ user, profile }, settings, studioNotificationEmail] =
      await Promise.all([
        getCurrentUserAndProfile(),
        getSiteSettings(),
        getServerNotificationEmail(),
      ]);

    if (!user || !profile) {
      return {
        ok: false,
        error: "Tu sesión expiró. Por favor inicia sesión de nuevo.",
      };
    }

    const supabase = await createClient();

    const { data: existingData, error: existingErr } = await supabase
      .from("appointments")
      .select("*")
      .eq("id", input.appointmentId)
      .eq("client_id", user.id)
      .maybeSingle();

    if (existingErr || !existingData) {
      return { ok: false, error: "No encontramos la cita que deseas modificar." };
    }

    const existing = existingData as Appointment;

    if (existing.status !== "pending" && existing.status !== "confirmed") {
      return {
        ok: false,
        error: "Solo puedes modificar citas pendientes o confirmadas.",
      };
    }

    const requestedMain =
      Array.isArray(input.mainServices) && input.mainServices.length > 0
        ? input.mainServices.filter((m) => m.quantity > 0)
        : input.mainServiceId
        ? [{ id: input.mainServiceId, quantity: 1 }]
        : [];

    if (requestedMain.length === 0) {
      return {
        ok: false,
        error: "Selecciona al menos un servicio principal.",
      };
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
      .in("id", requestedIds)
      .eq("is_active", true);

    if (servicesError || !servicesData) {
      return {
        ok: false,
        error: "No pudimos validar los servicios seleccionados.",
      };
    }

    const servicesMap = new Map<string, Service>(
      (servicesData as Service[]).map((s) => [s.id, s])
    );

    const resolvedMainServices: AppointmentAddon[] = [];
    let mainDuration = 0;
    let mainPrice = 0;

    for (const reqMain of requestedMain) {
      const service = servicesMap.get(reqMain.id);
      if (!service || service.category !== "main") continue;
      const qty = Math.min(10, Math.max(1, Math.floor(reqMain.quantity)));
      resolvedMainServices.push({
        id: service.id,
        name: service.name,
        quantity: qty,
        unit_price: Number(service.price),
        unit_duration: service.duration_minutes,
      });
      mainDuration += service.duration_minutes * qty;
      mainPrice += Number(service.price) * qty;
    }

    if (resolvedMainServices.length === 0) {
      return {
        ok: false,
        error: "Los servicios seleccionados ya no están disponibles.",
      };
    }

    const resolvedAddons: AppointmentAddon[] = [];
    let addonsDuration = 0;
    let addonsPrice = 0;

    for (const reqAddon of input.addons) {
      if (reqAddon.quantity <= 0) continue;
      const service = servicesMap.get(reqAddon.id);
      if (!service || service.category !== "addon") continue;
      const qty = Math.min(20, Math.max(1, Math.floor(reqAddon.quantity)));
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

    const totalDurationMinutes = mainDuration + addonsDuration;
    const subtotalPrice = mainPrice + addonsPrice;
    const summaryMainName = formatMainServicesSummary(resolvedMainServices);

    const tz = settings.studio_timezone || "America/Bogota";
    const todayISO = getNowInTimezone(tz).isoDate;

    // Validate optional promo (keep existing promo or apply new one)
    const promoResult = await resolvePromoForClient({
      supabase,
      clientId: profile.id,
      profile,
      settings,
      rawCode: input.promoCode ?? existing.promo_code ?? "",
      subtotal: subtotalPrice,
      selectedServiceIds: requestedIds,
      birthDate: profile.birth_date,
      todayISO,
      currencyCode: settings.currency_code,
      currencyLocale: settings.currency_locale,
    });
    if (!promoResult.ok) {
      return { ok: false, error: promoResult.error };
    }

    const discountAmount = promoResult.discountAmount;
    const totalPrice = Math.max(0, subtotalPrice - discountAmount);

    const startMin = timeToMinutes(input.startTime);
    const endMin = startMin + totalDurationMinutes;
    const workStartMin = timeToMinutes(settings.work_start_time);
    const workEndMin = timeToMinutes(settings.work_end_time);

    if (startMin < workStartMin || endMin > workEndMin) {
      return {
        ok: false,
        error:
          "El horario elegido excede el horario laboral del estudio.",
      };
    }

    const normalizedStart = minutesToTime(startMin);
    const normalizedEnd = minutesToTime(endMin);

    // Same min/max advance notice restrictions as new bookings on /reservar
    const minHours = Math.max(
      0,
      Number(settings.min_booking_notice_hours ?? 2)
    );
    const maxDays = Math.max(
      1,
      Number(settings.max_booking_advance_days ?? 30)
    );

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
            ? "No es posible modificar a un horario que ya pasó."
            : `Las citas modificadas deben tener al menos ${minHours} ${
                minHours === 1 ? "hora" : "horas"
              } de antelación.`,
      };
    }

    const maxAllowedDate = addDaysToISO(todayISO, maxDays);
    if (input.appointmentDate > maxAllowedDate) {
      return {
        ok: false,
        error: `Solo se permite programar hasta con ${maxDays} días de anticipación.`,
      };
    }

    const holiday = getColombianHoliday(input.appointmentDate);
    if (holiday) {
      return {
        ok: false,
        error: `El ${formatDateSpanish(input.appointmentDate)} es día festivo en Colombia (${holiday.name}). Por favor elige otra fecha disponible.`,
      };
    }

    const cleanNotes = (input.notes ?? "").trim().slice(0, 500);
    const wasConfirmed = existing.status === "confirmed";

    const { data: updatedData, error: updateError } = await supabase
      .from("appointments")
      .update({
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
        promo_code: promoResult.appliedCode,
        discount_amount: discountAmount,
        status: "pending",
        reminder_sent_at: null,
        notes: cleanNotes,
      })
      .eq("id", existing.id)
      .eq("client_id", user.id)
      .select("*")
      .single();

    if (updateError || !updatedData) {
      return {
        ok: false,
        error:
          updateError?.message ||
          "No se pudieron guardar los cambios. Intenta elegir otro horario.",
      };
    }

    const updated = updatedData as Appointment;

    // Build exact human-readable Before -> After diff for admin email
    const changes: AppointmentChangeItem[] = [];

    if (existing.appointment_date !== updated.appointment_date) {
      changes.push({
        field: "Fecha",
        before: formatDateSpanish(existing.appointment_date),
        after: formatDateSpanish(updated.appointment_date),
      });
    }

    const oldTimeRange = `${formatTime12h(existing.start_time)} – ${formatTime12h(
      existing.end_time
    )}`;
    const newTimeRange = `${formatTime12h(updated.start_time)} – ${formatTime12h(
      updated.end_time
    )}`;
    if (oldTimeRange !== newTimeRange) {
      changes.push({
        field: "Horario",
        before: oldTimeRange,
        after: newTimeRange,
      });
    }

    if (existing.main_service_name !== updated.main_service_name) {
      changes.push({
        field: "Servicios",
        before: existing.main_service_name,
        after: updated.main_service_name,
      });
    }

    const formatAddonsText = (list: unknown) => {
      if (!Array.isArray(list) || list.length === 0) return "Sin adicionales";
      return (list as AppointmentAddon[])
        .map((a) => (a.quantity > 1 ? `${a.name} × ${a.quantity}` : a.name))
        .join(", ");
    };
    const oldAddonsTxt = formatAddonsText(existing.addons);
    const newAddonsTxt = formatAddonsText(updated.addons);
    if (oldAddonsTxt !== newAddonsTxt) {
      changes.push({
        field: "Adicionales",
        before: oldAddonsTxt,
        after: newAddonsTxt,
      });
    }

    if (existing.total_duration_minutes !== updated.total_duration_minutes) {
      changes.push({
        field: "Duración total",
        before: formatDuration(existing.total_duration_minutes),
        after: formatDuration(updated.total_duration_minutes),
      });
    }

    if (Number(existing.total_price) !== Number(updated.total_price)) {
      changes.push({
        field: "Total",
        before: formatCurrency(
          Number(existing.total_price),
          settings.currency_code,
          settings.currency_locale
        ),
        after: formatCurrency(
          Number(updated.total_price),
          settings.currency_code,
          settings.currency_locale
        ),
      });
    }

    if ((existing.notes ?? "").trim() !== cleanNotes) {
      changes.push({
        field: "Notas",
        before: (existing.notes ?? "").trim() || "Sin notas",
        after: cleanNotes || "Sin notas",
      });
    }

    if (wasConfirmed) {
      changes.push({
        field: "Estado",
        before: "Confirmada",
        after: "Pendiente por nueva confirmación",
      });
    }

    const sharedDetails = {
      brandName: settings.brand_name,
      clientName: updated.client_name,
      clientEmail: updated.client_email,
      appointmentDate: updated.appointment_date,
      startTime: updated.start_time,
      endTime: updated.end_time,
      mainServiceName: updated.main_service_name,
      mainServicePrice: Number(updated.main_service_price),
      mainServiceDuration: updated.main_service_duration,
      addons: resolvedAddons,
      totalDurationMinutes: updated.total_duration_minutes,
      totalPrice: Number(updated.total_price),
      currencyCode: settings.currency_code,
      currencyLocale: settings.currency_locale,
      notes: updated.notes,
    };

    await Promise.all([
      sendAppointmentModifiedAdminEmail({
        ...sharedDetails,
        toEmail: studioNotificationEmail,
        wasConfirmed,
        changes,
      }),
      sendAppointmentModifiedClientEmail({
        ...sharedDetails,
        studioReplyTo: studioNotificationEmail,
      }),
      sendPushToAdmins({
        title: wasConfirmed
          ? "✏️ Cita confirmada modificada"
          : "✏️ Cita modificada",
        body: `${updated.client_name} actualizó su cita para el ${formatDateSpanish(
          updated.appointment_date
        )} (${formatTime12h(updated.start_time)}). Requiere confirmación.`,
        url: "/admin",
        tag: `modified-booking-${updated.id}`,
      }),
    ]);

    revalidatePath("/reservar");
    revalidatePath("/admin");
    return { ok: true, appointment: updated };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Error inesperado al modificar tu cita.",
    };
  }
}

export async function saveClientBirthdayAction(birthDate: string): Promise<
  | {
      ok: true;
      birthDate: string;
      birthdayPromo?: {
        code: string;
        title: string;
        discountLabel: string;
      } | null;
    }
  | { ok: false; error: string }
> {
  try {
    const [{ user, profile }, settings, studioNotificationEmail] =
      await Promise.all([
        getCurrentUserAndProfile(),
        getSiteSettings(),
        getServerNotificationEmail(),
      ]);

    if (!user || !profile) {
      return { ok: false, error: "Debes iniciar sesión." };
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
      return { ok: false, error: "Selecciona una fecha de cumpleaños válida." };
    }

    const supabase = await createClient();
    const tz = settings.studio_timezone || "America/Bogota";
    const todayISO = getNowInTimezone(tz).isoDate;
    const currentYear = Number(todayISO.split("-")[0]);
    const currentMonth = Number(todayISO.split("-")[1]);
    const birthMonth = Number(birthDate.split("-")[1]);

    const { error } = await supabase
      .from("profiles")
      .update({
        birth_date: birthDate,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);

    if (error) {
      return { ok: false, error: error.message };
    }

    let birthdayPromo: {
      code: string;
      title: string;
      discountLabel: string;
    } | null = null;

    // If it's currently their birthday month, look for active birthday promo & email it!
    if (birthMonth === currentMonth) {
      const { data: bdayData } = await supabase
        .from("promotions")
        .select("*")
        .eq("is_active", true)
        .eq("is_birthday_promo", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (bdayData) {
        const promo = bdayData as Promotion;
        const discountLabel =
          promo.discount_type === "percentage"
            ? `${Number(promo.discount_value)}% de descuento`
            : `${formatCurrency(
                Number(promo.discount_value),
                settings.currency_code,
                settings.currency_locale
              )} de descuento`;

        birthdayPromo = {
          code: promo.code,
          title: promo.title,
          discountLabel,
        };

        if (profile.birthday_code_last_sent_year !== currentYear) {
          await sendPromotionalAnnouncementEmail({
            brandName: settings.brand_name,
            studioReplyTo: studioNotificationEmail,
            title: `🎂 ¡Feliz mes de cumpleaños! Aquí tienes tu regalo`,
            message: `Queremos celebrar contigo en ${settings.brand_name}. Usa este código especial al agendar tu próxima cita durante tu mes de cumpleaños.`,
            promo: {
              code: promo.code,
              title: promo.title,
              discountLabel,
              validUntil: promo.valid_until,
            },
            recipients: [
              {
                email: profile.email,
                full_name: profile.full_name || "Clienta",
              },
            ],
          });

          await supabase
            .from("profiles")
            .update({ birthday_code_last_sent_year: currentYear })
            .eq("id", user.id);
        }
      }
    }

    revalidatePath("/reservar");
    return { ok: true, birthDate, birthdayPromo };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "No pudimos guardar tu fecha de cumpleaños.",
    };
  }
}

export async function cancelOwnAppointmentAction(
  appointmentId: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const [{ user }, settings, studioNotificationEmail] = await Promise.all([
    getCurrentUserAndProfile(),
    getSiteSettings(),
    getServerNotificationEmail(),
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
    return {
      ok: false,
      error: error?.message || "No se pudo cancelar la cita.",
    };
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
      toEmail: studioNotificationEmail,
      studioReplyTo: studioNotificationEmail,
      cancelledBy: "client" as const,
    };

    await Promise.all([
      sendClientBookingCancelledEmail(cancelPayload),
      sendAdminBookingCancelledEmail(cancelPayload),
      sendPushToAdmins({
        title: "❌ Cita cancelada por clienta",
        body: `${appt.client_name} canceló su cita del ${formatDateSpanish(
          appt.appointment_date
        )} (${formatTime12h(appt.start_time)}).`,
        url: "/admin",
        tag: `cancelled-booking-${appt.id}`,
      }),
    ]);
  }

  revalidatePath("/reservar");
  revalidatePath("/admin");
  return { ok: true };
}

export async function updateOwnProfileAction(input: {
  full_name: string;
  phone: string;
  birth_date?: string | null;
}): Promise<
  | { ok: true; profile: import("@/lib/types").Profile }
  | { ok: false; error: string }
> {
  try {
    const { user, profile } = await getCurrentUserAndProfile();
    if (!user || !profile) {
      return { ok: false, error: "Debes iniciar sesión para editar tu perfil." };
    }

    const cleanName = input.full_name.trim().slice(0, 120);
    const cleanPhone = input.phone.trim().slice(0, 40);
    if (!cleanName) {
      return { ok: false, error: "Tu nombre no puede estar vacío." };
    }

    const payload: Record<string, unknown> = {
      full_name: cleanName,
      phone: cleanPhone,
      updated_at: new Date().toISOString(),
    };

    // Clients can set birth_date if not yet set (protected by DB trigger once saved)
    if (
      !profile.birth_date &&
      input.birth_date &&
      /^\d{4}-\d{2}-\d{2}$/.test(input.birth_date)
    ) {
      payload.birth_date = input.birth_date;
    }

    const supabase = await createClient();
    const { data, error } = await supabase
      .from("profiles")
      .update(payload)
      .eq("id", user.id)
      .select("*")
      .single();

    if (error || !data) {
      return {
        ok: false,
        error: error?.message || "No se pudo actualizar tu perfil.",
      };
    }

    revalidatePath("/reservar");
    revalidatePath("/admin");
    return { ok: true, profile: data as import("@/lib/types").Profile };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Error actualizando tu perfil.",
    };
  }
}
