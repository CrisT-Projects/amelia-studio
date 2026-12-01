"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Ban,
  Calendar,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  LogOut,
  Menu,
  Minus,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  addDaysToISO,
  computeAvailableSlots,
  formatDateSpanish,
  formatTime12h,
  formatWorkingDaysSummary,
  getLocalTodayISO,
  isWorkingDay,
} from "@/lib/availability";
import { formatCurrency, formatDuration } from "@/lib/themes";
import { sortServicesList } from "@/lib/service-sort";
import { BrandMark } from "@/components/BrandMark";
import { StatusBadge } from "@/components/StatusBadge";
import { AddToCalendarButton } from "@/components/AddToCalendarButton";
import { ServiceSortControl } from "@/components/ServiceSortControl";
import {
  cancelOwnAppointmentAction,
  createAppointmentAction,
} from "@/app/reservar/actions";
import type {
  Appointment,
  BlockedDate,
  BusySlot,
  Profile,
  Service,
  ServiceSortMode,
  SiteSettings,
} from "@/lib/types";

interface ClientBookingPanelProps {
  profile: Profile;
  settings: SiteSettings;
  initialTab?: "book" | "history";
  initialServices: Service[];
  initialBlockedDates: BlockedDate[];
  initialAppointments: Appointment[];
}

export function ClientBookingPanel({
  profile,
  settings,
  initialTab = "book",
  initialServices,
  initialBlockedDates,
  initialAppointments,
}: ClientBookingPanelProps) {
  const isAdminUser = profile.role?.trim().toLowerCase() === "admin";
  const [activeTab, setActiveTab] = useState<"book" | "history">(initialTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const slotsSectionRef = useRef<HTMLElement>(null);

  const [services, setServices] = useState<Service[]>(initialServices);
  const [serviceSort, setServiceSort] = useState<ServiceSortMode>("relevance");
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>(initialBlockedDates);
  const [appointments, setAppointments] = useState<Appointment[]>(initialAppointments);

  const mainServices = useMemo(
    () =>
      sortServicesList(
        services.filter((s) => s.category === "main" && s.is_active),
        serviceSort
      ),
    [services, serviceSort]
  );
  const addonServices = useMemo(
    () =>
      sortServicesList(
        services.filter((s) => s.category === "addon" && s.is_active),
        serviceSort
      ),
    [services, serviceSort]
  );

  const [selectedMainId, setSelectedMainId] = useState<string>(
    mainServices[0]?.id ?? ""
  );
  const [addonQuantities, setAddonQuantities] = useState<Record<string, number>>({});
  const [selectedDate, setSelectedDate] = useState<string>(getLocalTodayISO());
  const [busySlots, setBusySlots] = useState<BusySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [selectedStartTime, setSelectedStartTime] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [reschedulingLabel, setReschedulingLabel] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const todayISO = getLocalTodayISO();
  const minNoticeHours = Math.max(0, Number(settings.min_booking_notice_hours ?? 2));
  const maxAdvanceDays = Math.max(1, Number(settings.max_booking_advance_days ?? 30));
  const maxDateISO = isAdminUser
    ? undefined
    : addDaysToISO(todayISO, maxAdvanceDays);

  // Close mobile dropdown on outside click
  useEffect(() => {
    if (!mobileMenuOpen) return;
    function handleClick(e: MouseEvent) {
      if (
        mobileMenuRef.current &&
        !mobileMenuRef.current.contains(e.target as Node)
      ) {
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [mobileMenuOpen]);

  const selectedMain = useMemo(
    () => mainServices.find((s) => s.id === selectedMainId) ?? null,
    [mainServices, selectedMainId]
  );

  // Real-time subscription for dynamic catalog & blocked dates
  useEffect(() => {
    const supabase = createClient();

    const channel = supabase
      .channel("client-booking-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "services" },
        async () => {
          const { data } = await supabase
            .from("services")
            .select("*")
            .eq("is_active", true)
            .order("sort_order", { ascending: true })
            .order("name", { ascending: true });
          if (data) setServices(data as Service[]);
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "blocked_dates" },
        async () => {
          const { data } = await supabase
            .from("blocked_dates")
            .select("*")
            .order("blocked_date", { ascending: true });
          if (data) {
            setBlockedDates(
              (data as BlockedDate[]).map((b) => ({
                ...b,
                reason: b.show_reason_to_client ? b.reason : "",
              }))
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  // Load non-cancelled busy slots whenever date changes
  useEffect(() => {
    let active = true;
    async function loadBusySlots() {
      setLoadingSlots(true);
      setSelectedStartTime("");
      const supabase = createClient();
      const { data, error } = await supabase.rpc("get_busy_slots", {
        p_date: selectedDate,
      });

      if (!active) return;
      if (!error && Array.isArray(data)) {
        setBusySlots(data as BusySlot[]);
      } else {
        setBusySlots([]);
      }
      setLoadingSlots(false);
    }

    if (selectedDate) {
      loadBusySlots();
    }

    return () => {
      active = false;
    };
  }, [selectedDate]);

  const blockedForSelectedDate = useMemo(
    () => blockedDates.filter((b) => b.blocked_date === selectedDate),
    [blockedDates, selectedDate]
  );

  const fullDayBlockedRecord = useMemo(
    () =>
      blockedForSelectedDate.find((b) => !b.start_time && !b.end_time) ?? null,
    [blockedForSelectedDate]
  );

  const partialBlockedSlots = useMemo(
    () =>
      blockedForSelectedDate
        .filter((b) => Boolean(b.start_time && b.end_time))
        .map((b) => ({
          start_time: b.start_time!,
          end_time: b.end_time!,
          reason: b.reason,
        })),
    [blockedForSelectedDate]
  );

  const isSelectedDayWorking = useMemo(
    () => isWorkingDay(selectedDate, settings.working_days),
    [selectedDate, settings.working_days]
  );

  const isBeyondMaxAdvance = useMemo(() => {
    if (isAdminUser || !maxDateISO) return false;
    return selectedDate > maxDateISO;
  }, [isAdminUser, maxDateISO, selectedDate]);

  const selectedAddonsList = useMemo(() => {
    return addonServices
      .map((addon) => ({
        service: addon,
        quantity: addonQuantities[addon.id] ?? 0,
      }))
      .filter((item) => item.quantity > 0);
  }, [addonServices, addonQuantities]);

  const totalDuration = useMemo(() => {
    const mainDur = selectedMain?.duration_minutes ?? 0;
    const addonsDur = selectedAddonsList.reduce(
      (sum, item) => sum + item.service.duration_minutes * item.quantity,
      0
    );
    return mainDur + addonsDur;
  }, [selectedMain, selectedAddonsList]);

  const totalPrice = useMemo(() => {
    const mainPrice = Number(selectedMain?.price ?? 0);
    const addonsPrice = selectedAddonsList.reduce(
      (sum, item) => sum + Number(item.service.price) * item.quantity,
      0
    );
    return mainPrice + addonsPrice;
  }, [selectedMain, selectedAddonsList]);

  const availableSlots = useMemo(() => {
    return computeAvailableSlots({
      selectedDate,
      totalDurationMinutes: totalDuration,
      busySlots,
      blockedTimeSlots: partialBlockedSlots,
      workingDays: settings.working_days,
      workStartTime: settings.work_start_time,
      workEndTime: settings.work_end_time,
      intervalMinutes: settings.slot_interval_minutes,
      isBlockedDate: Boolean(fullDayBlockedRecord),
      minNoticeHours,
      maxAdvanceDays,
      bypassNoticeLimits: isAdminUser,
    });
  }, [
    selectedDate,
    totalDuration,
    busySlots,
    partialBlockedSlots,
    settings.working_days,
    settings.work_start_time,
    settings.work_end_time,
    settings.slot_interval_minutes,
    fullDayBlockedRecord,
    minNoticeHours,
    maxAdvanceDays,
    isAdminUser,
  ]);

  const selectedSlotObj = useMemo(
    () =>
      availableSlots.find((slot) => slot.startTime === selectedStartTime) ??
      null,
    [availableSlots, selectedStartTime]
  );

  useEffect(() => {
    if (
      selectedStartTime &&
      !availableSlots.some((slot) => slot.startTime === selectedStartTime)
    ) {
      setSelectedStartTime("");
    }
  }, [availableSlots, selectedStartTime]);

  function updateAddonQuantity(service: Service, delta: number) {
    setAddonQuantities((prev) => {
      const current = prev[service.id] ?? 0;
      const max = service.allow_quantity ? 10 : 1;
      const next = Math.max(0, Math.min(max, current + delta));
      return { ...prev, [service.id]: next };
    });
  }

  function handleStartReschedule(appt: Appointment) {
    if (
      appt.main_service_id &&
      mainServices.some((s) => s.id === appt.main_service_id)
    ) {
      setSelectedMainId(appt.main_service_id);
    }
    const restoredAddons: Record<string, number> = {};
    if (Array.isArray(appt.addons)) {
      for (const a of appt.addons) {
        if (addonServices.some((s) => s.id === a.id)) {
          restoredAddons[a.id] = a.quantity;
        }
      }
    }
    setAddonQuantities(restoredAddons);
    setNotes(appt.notes ?? "");
    setSelectedDate(todayISO);
    setSelectedStartTime("");
    setReschedulingLabel(appt.main_service_name);
    setFeedback(null);
    setActiveTab("book");
    setTimeout(() => {
      slotsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 100);
  }

  function handleBookAppointment() {
    if (!selectedMain || !selectedStartTime) return;
    setFeedback(null);

    startTransition(async () => {
      const result = await createAppointmentAction({
        mainServiceId: selectedMain.id,
        addons: selectedAddonsList.map((item) => ({
          id: item.service.id,
          quantity: item.quantity,
        })),
        appointmentDate: selectedDate,
        startTime: selectedStartTime,
        notes,
      });

      if (!result.ok) {
        setFeedback({ type: "error", message: result.error });
        return;
      }

      setAppointments((prev) => [result.appointment, ...prev]);
      setBusySlots((prev) => [
        ...prev,
        {
          start_time: result.appointment.start_time,
          end_time: result.appointment.end_time,
        },
      ]);
      setSelectedStartTime("");
      setAddonQuantities({});
      setNotes("");
      setReschedulingLabel(null);
      setFeedback({
        type: "success",
        message: `¡Tu cita quedó agendada para el ${formatDateSpanish(
          result.appointment.appointment_date
        )} a las ${formatTime12h(result.appointment.start_time)}!`,
      });
      setActiveTab("history");
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  async function handleCancelOwn(appointmentId: string) {
    setCancellingId(appointmentId);
    const res = await cancelOwnAppointmentAction(appointmentId);
    if (res.ok) {
      setAppointments((prev) =>
        prev.map((a) =>
          a.id === appointmentId ? { ...a, status: "cancelled" } : a
        )
      );
      const supabase = createClient();
      const { data } = await supabase.rpc("get_busy_slots", {
        p_date: selectedDate,
      });
      if (Array.isArray(data)) setBusySlots(data as BusySlot[]);
    }
    setCancellingId(null);
  }

  const upcomingBlockedDates = useMemo(() => {
    return blockedDates.filter((b) => b.blocked_date >= todayISO).slice(0, 4);
  }, [blockedDates, todayISO]);

  return (
    <div className="min-h-screen flex flex-col pb-24 lg:pb-0">
      <div className="h-1.5 w-full bg-gradient-to-r from-primary via-accent to-accent/70" />
      {/* Minimalist Responsive Header */}
      <header className="sticky top-0 z-30 border-b border-accent/20 bg-bg/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-3.5">
          <BrandMark settings={settings} size="sm" />

          {/* Desktop Controls */}
          <div className="hidden sm:flex items-center gap-3">
            {isAdminUser && (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 rounded-full border border-accent/50 bg-accent/10 px-3.5 py-1.5 text-xs font-medium text-fg hover:bg-accent/20 transition"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-accent" />
                Panel Admin
              </Link>
            )}
            <div className="text-right">
              <p className="text-sm font-medium text-fg leading-tight">
                {profile.full_name || "Clienta"}
              </p>
              <p className="text-xs text-muted-fg">{profile.email}</p>
            </div>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                title="Cerrar sesión"
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-muted transition cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Salir
              </button>
            </form>
          </div>

          {/* Mobile Compact Dropdown Menu */}
          <div ref={mobileMenuRef} className="relative sm:hidden">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((p) => !p)}
              aria-label="Menú de cuenta"
              className="rounded-full border border-border bg-surface p-2 text-fg hover:bg-surface-muted cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>

            {mobileMenuOpen && (
              <div className="absolute right-0 top-11 z-40 w-56 overflow-hidden rounded-2xl border border-accent/25 bg-surface p-2 shadow-xl">
                <div className="border-b border-border/70 px-3 py-2">
                  <p className="text-xs font-semibold text-fg truncate">
                    {profile.full_name || "Clienta"}
                  </p>
                  <p className="text-[11px] text-muted-fg truncate">
                    {profile.email}
                  </p>
                </div>
                {isAdminUser && (
                  <Link
                    href="/admin"
                    onClick={() => setMobileMenuOpen(false)}
                    className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-fg hover:bg-accent/10 hover:text-accent"
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-accent" />
                    Ir al Panel Admin
                  </Link>
                )}
                <form action="/auth/signout" method="post" className="mt-1">
                  <button
                    type="submit"
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-rose-800 hover:bg-rose-50 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Cerrar sesión
                  </button>
                </form>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-8">
        {/* Welcome + Compact Tabs */}
        <div className="flex flex-col gap-3.5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="hidden sm:block text-xs font-semibold uppercase tracking-[0.2em] text-accent">
              Panel de Reservas
            </p>
            <h1 className="font-display text-2xl font-semibold text-fg sm:mt-1 sm:text-4xl">
              Hola, {profile.full_name?.split(" ")[0] || "bienvenida"}
            </h1>
          </div>

          <div className="grid grid-cols-2 rounded-full border border-accent/25 bg-surface p-1 shadow-xs sm:inline-flex">
            <button
              type="button"
              onClick={() => setActiveTab("book")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition cursor-pointer ${
                activeTab === "book"
                  ? "bg-accent text-accent-fg shadow-xs"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Reservar
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("history")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium transition cursor-pointer ${
                activeTab === "history"
                  ? "bg-accent text-accent-fg shadow-xs"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              <History className="h-3.5 w-3.5" />
              Mis citas ({appointments.length})
            </button>
          </div>
        </div>

        {/* Rescheduling Context Banner */}
        {reschedulingLabel && activeTab === "book" && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 text-xs text-fg">
            <div className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-accent shrink-0" />
              <span>
                Reagendando <strong>{reschedulingLabel}</strong> · Elige tu nueva
                fecha y horario disponible.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setReschedulingLabel(null)}
              className="text-muted-fg hover:text-fg cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Feedback banner */}
        {feedback && (
          <div
            className={`mt-5 flex items-start gap-3 rounded-2xl border p-3.5 text-xs sm:text-sm ${
              feedback.type === "success"
                ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                : "border-rose-300 bg-rose-50 text-rose-950"
            }`}
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700" />
            )}
            <div className="flex-1">{feedback.message}</div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-xs underline opacity-70 hover:opacity-100 cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        )}

        {activeTab === "book" ? (
          <div className="mt-6 grid gap-6 lg:mt-8 lg:grid-cols-12 lg:gap-8">
            {/* Left column: Services, Addons, Date & Slots */}
            <div className="space-y-5 sm:space-y-7 lg:col-span-8">
              {/* Step 1: Main Service */}
              <section className="rounded-3xl border border-border bg-surface p-4 sm:p-6 shadow-xs">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                      Paso 1
                    </span>
                    <h2 className="font-display text-xl font-semibold text-fg sm:text-2xl">
                      Elige tu servicio principal
                    </h2>
                  </div>
                  <ServiceSortControl
                    value={serviceSort}
                    onChange={setServiceSort}
                  />
                </div>

                {mainServices.length === 0 ? (
                  <p className="mt-4 text-sm text-muted-fg">
                    Aún no hay servicios activos en el catálogo.
                  </p>
                ) : (
                  <div className="mt-4 grid gap-2.5 sm:gap-3 sm:grid-cols-2">
                    {mainServices.map((service) => {
                      const isSelected = service.id === selectedMainId;
                      return (
                        <button
                          key={service.id}
                          type="button"
                          onClick={() => setSelectedMainId(service.id)}
                          className={`group text-left rounded-2xl border p-3.5 sm:p-4 transition cursor-pointer ${
                            isSelected
                              ? "border-accent bg-accent/10 ring-2 ring-accent/25 shadow-xs"
                              : "border-border bg-bg/30 hover:border-accent/60 hover:bg-surface-muted/40"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-sm text-fg">
                              {service.name}
                            </p>
                            <span className="shrink-0 rounded-full bg-accent/12 px-2.5 py-0.5 text-[11px] font-semibold text-accent border border-accent/25">
                              {formatDuration(service.duration_minutes)}
                            </span>
                          </div>
                          {service.description && (
                            <p className="mt-1 hidden sm:block text-xs text-muted-fg line-clamp-2">
                              {service.description}
                            </p>
                          )}
                          <p className="mt-2 sm:mt-3 font-display text-xl font-semibold text-fg">
                            {formatCurrency(
                              Number(service.price),
                              settings.currency_code,
                              settings.currency_locale
                            )}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Step 2: Add-ons */}
              {addonServices.length > 0 && (
                <section className="rounded-3xl border border-border bg-surface p-4 sm:p-6 shadow-xs">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                    Paso 2 · Opcional
                  </span>
                  <h2 className="font-display text-xl font-semibold text-fg sm:text-2xl">
                    Diseños extra y adicionales
                  </h2>

                  <div className="mt-3 divide-y divide-border/70">
                    {addonServices.map((addon) => {
                      const qty = addonQuantities[addon.id] ?? 0;
                      return (
                        <div
                          key={addon.id}
                          className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-0"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-fg truncate">
                              {addon.name}
                            </p>
                            <p className="text-xs text-muted-fg">
                              +{formatDuration(addon.duration_minutes)} ·{" "}
                              {formatCurrency(
                                Number(addon.price),
                                settings.currency_code,
                                settings.currency_locale
                              )}
                            </p>
                          </div>

                          {addon.allow_quantity ? (
                            <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-bg/60 p-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => updateAddonQuantity(addon, -1)}
                                disabled={qty === 0}
                                aria-label={`Quitar ${addon.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-full bg-surface text-fg border border-border hover:bg-surface-muted disabled:opacity-40 cursor-pointer"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="w-5 text-center text-xs font-semibold text-fg">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateAddonQuantity(addon, 1)}
                                aria-label={`Agregar ${addon.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-accent-fg hover:opacity-90 cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                updateAddonQuantity(addon, qty > 0 ? -1 : 1)
                              }
                              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                                qty > 0
                                  ? "bg-accent text-accent-fg"
                                  : "border border-border bg-bg/60 text-fg hover:bg-surface-muted"
                              }`}
                            >
                              {qty > 0 ? "Listo ✓" : "+ Agregar"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Step 3: Date & Available Time Slots */}
              <section
                ref={slotsSectionRef}
                className="rounded-3xl border border-border bg-surface p-4 sm:p-6 shadow-xs"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                      Paso 3
                    </span>
                    <h2 className="font-display text-xl font-semibold text-fg sm:text-2xl">
                      Fecha y horario disponible
                    </h2>
                    <p className="mt-1 text-xs text-muted-fg">
                      {formatWorkingDaysSummary(settings.working_days)} ·{" "}
                      {formatTime12h(settings.work_start_time)}–
                      {formatTime12h(settings.work_end_time)}
                      {!isAdminUser && (
                        <>
                          {" "}
                          · Antelación:{" "}
                          {minNoticeHours > 0 ? `mín. ${minNoticeHours} h` : "inmediata"} / máx.{" "}
                          {maxAdvanceDays} d
                        </>
                      )}
                    </p>
                  </div>

                  <div className="w-full sm:w-52">
                    <div className="relative">
                      <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" />
                      <input
                        type="date"
                        min={todayISO}
                        max={maxDateISO}
                        value={selectedDate}
                        onChange={(e) => {
                          const next = e.target.value;
                          if (!next) return;
                          setSelectedDate(next < todayISO ? todayISO : next);
                        }}
                        className="w-full rounded-xl border border-border bg-bg/50 py-2.5 pl-9 pr-3 text-sm font-medium text-fg focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                      />
                    </div>
                  </div>
                </div>

                {upcomingBlockedDates.length > 0 && (
                  <div className="mt-3 hidden sm:flex flex-wrap items-center gap-2 text-xs text-muted-fg">
                    <span className="font-medium">Próximos bloqueos:</span>
                    {upcomingBlockedDates.map((b) => (
                      <span
                        key={b.id}
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-muted px-2.5 py-0.5 text-[11px]"
                      >
                        <Ban className="h-3 w-3 text-accent" />
                        {b.blocked_date}
                        {b.start_time && b.end_time
                          ? ` (${formatTime12h(b.start_time)}–${formatTime12h(
                              b.end_time
                            )})`
                          : ""}
                        {b.show_reason_to_client && b.reason
                          ? ` · ${b.reason}`
                          : ""}
                      </span>
                    ))}
                  </div>
                )}

                <div className="mt-5">
                  {isBeyondMaxAdvance ? (
                    <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950">
                      <Ban className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                      <div>
                        <p className="font-semibold">
                          Fecha fuera del rango permitido
                        </p>
                        <p className="mt-0.5 text-xs opacity-90">
                          Solo se permite agendar hasta con {maxAdvanceDays} días
                          de anticipación (hasta el {maxDateISO}).
                        </p>
                      </div>
                    </div>
                  ) : !isSelectedDayWorking ? (
                    <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950">
                      <Ban className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                      <div>
                        <p className="font-semibold capitalize">
                          Sin atención el {formatDateSpanish(selectedDate)}
                        </p>
                        <p className="mt-0.5 text-xs opacity-90">
                          Días laborables:{" "}
                          {formatWorkingDaysSummary(settings.working_days)}.
                        </p>
                      </div>
                    </div>
                  ) : fullDayBlockedRecord ? (
                    <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950">
                      <Ban className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                      <div>
                        <p className="font-semibold">
                          Sin servicio el {formatDateSpanish(selectedDate)}
                        </p>
                        <p className="mt-0.5 text-xs opacity-90">
                          {fullDayBlockedRecord.show_reason_to_client &&
                          fullDayBlockedRecord.reason
                            ? `Motivo: ${fullDayBlockedRecord.reason}.`
                            : "No hay atención disponible en esta fecha. Prueba elegir otro día."}
                        </p>
                      </div>
                    </div>
                  ) : loadingSlots ? (
                    <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-fg">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Consultando bloques libres...
                    </div>
                  ) : !selectedMain ? (
                    <p className="py-6 text-center text-sm text-muted-fg">
                      Primero selecciona un servicio principal.
                    </p>
                  ) : availableSlots.length === 0 ? (
                    <div className="rounded-2xl border border-border bg-bg/50 p-5 text-center text-xs sm:text-sm text-muted-fg">
                      No hay bloques libres de{" "}
                      <strong>{formatDuration(totalDuration)}</strong> para esta
                      fecha
                      {!isAdminUser && minNoticeHours > 0
                        ? ` (recuerda que se requiere mínimo ${minNoticeHours} h de antelación)`
                        : ""}
                      . Prueba otro día.
                    </div>
                  ) : (
                    <div>
                      <p className="mb-3 text-xs text-muted-fg capitalize">
                        {formatDateSpanish(selectedDate)} ·{" "}
                        {availableSlots.length} horario(s) libre(s):
                      </p>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {availableSlots.map((slot) => {
                          const isChosen = slot.startTime === selectedStartTime;
                          return (
                            <button
                              key={slot.startTime}
                              type="button"
                              onClick={() => setSelectedStartTime(slot.startTime)}
                              className={`flex flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition cursor-pointer ${
                                isChosen
                                  ? "border-accent bg-accent text-accent-fg shadow-sm"
                                  : "border-border bg-bg/40 text-fg hover:border-accent hover:bg-surface-muted"
                              }`}
                            >
                              <span className="text-xs sm:text-sm font-semibold">
                                {slot.startLabel}
                              </span>
                              <span
                                className={`hidden sm:inline text-[10px] ${
                                  isChosen ? "opacity-85" : "text-muted-fg"
                                }`}
                              >
                                hasta {slot.endLabel}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Compact Mobile Notes Input */}
                <div className="mt-5 border-t border-border/60 pt-4 lg:hidden">
                  <label className="mb-1.5 block text-xs font-medium text-muted-fg">
                    Notas o preferencias (opcional)
                  </label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Tonos beige, uñas almendradas..."
                    className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2.5 text-xs text-fg placeholder:text-muted-fg/70 focus:border-accent focus:outline-none"
                  />
                </div>
              </section>
            </div>

            {/* Desktop Sticky Booking Summary */}
            <aside className="hidden lg:block lg:col-span-4">
              <div className="sticky top-24 relative overflow-hidden rounded-3xl border border-accent/35 bg-surface p-6 shadow-md space-y-5">
                <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-primary via-accent to-accent/60" />
                <div className="pt-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                    Resumen de tu cita
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-semibold text-fg">
                    Confirmación en 1 clic
                  </h3>
                </div>

                <div className="space-y-3 border-y border-border/70 py-4 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-fg">Servicio</span>
                    <span className="font-medium text-right text-fg">
                      {selectedMain?.name ?? "Sin seleccionar"}
                    </span>
                  </div>

                  {selectedAddonsList.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <span className="text-xs text-muted-fg">Adicionales:</span>
                      {selectedAddonsList.map(({ service, quantity }) => (
                        <div
                          key={service.id}
                          className="flex justify-between gap-2 text-xs"
                        >
                          <span className="text-fg">
                            {service.name}
                            {quantity > 1 ? ` × ${quantity}` : ""}
                          </span>
                          <span className="text-muted-fg">
                            {formatCurrency(
                              Number(service.price) * quantity,
                              settings.currency_code,
                              settings.currency_locale
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex justify-between gap-2 pt-1">
                    <span className="text-muted-fg">Fecha</span>
                    <span className="font-medium capitalize text-right text-fg">
                      {selectedDate}
                    </span>
                  </div>

                  <div className="flex justify-between gap-2">
                    <span className="text-muted-fg">Horario</span>
                    <span className="font-medium text-right text-fg">
                      {selectedSlotObj
                        ? `${selectedSlotObj.startLabel} – ${selectedSlotObj.endLabel}`
                        : "Elige un bloque"}
                    </span>
                  </div>

                  <div className="flex justify-between gap-2">
                    <span className="text-muted-fg">Duración total</span>
                    <span className="inline-flex items-center gap-1 font-medium text-fg">
                      <Clock className="h-3.5 w-3.5 text-accent" />
                      {formatDuration(totalDuration)}
                    </span>
                  </div>
                </div>

                <div className="flex items-baseline justify-between">
                  <span className="text-sm font-medium text-muted-fg">
                    Total estimado
                  </span>
                  <span className="font-display text-3xl font-semibold text-accent">
                    {formatCurrency(
                      totalPrice,
                      settings.currency_code,
                      settings.currency_locale
                    )}
                  </span>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted-fg">
                    Notas o preferencias (opcional)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Ej. Prefiero tonos beige, uñas almendradas..."
                    className="w-full rounded-xl border border-border bg-bg/50 p-3 text-xs text-fg placeholder:text-muted-fg/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                  />
                </div>

                <button
                  type="button"
                  disabled={!selectedMain || !selectedStartTime || isPending}
                  onClick={handleBookAppointment}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3.5 text-sm font-semibold text-accent-fg shadow-md shadow-accent/20 transition hover:opacity-92 disabled:opacity-45 cursor-pointer"
                >
                  {isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Reservando...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      Reservar este horario
                    </>
                  )}
                </button>
              </div>
            </aside>
          </div>
        ) : (
          /* Personal Appointment History */
          <section className="mt-6 space-y-3 sm:mt-8 sm:space-y-4">
            {appointments.length === 0 ? (
              <div className="rounded-3xl border border-border bg-surface p-10 text-center">
                <Calendar className="mx-auto h-9 w-9 text-muted-fg/60" />
                <h2 className="mt-3 font-display text-2xl font-semibold text-fg">
                  Aún no tienes citas agendadas
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-muted-fg">
                  Explora nuestros servicios y reserva tu primer espacio en un
                  clic.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("book")}
                  className="mt-5 rounded-full bg-accent px-6 py-2.5 text-xs sm:text-sm font-semibold text-accent-fg hover:opacity-90 transition cursor-pointer"
                >
                  Agendar mi primera cita
                </button>
              </div>
            ) : (
              <div className="grid gap-3 sm:gap-4">
                {appointments.map((appt) => {
                  const canCancel =
                    (appt.status === "pending" || appt.status === "confirmed") &&
                    appt.appointment_date >= todayISO;
                  return (
                    <div
                      key={appt.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5 shadow-xs sm:flex-row sm:items-center"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={appt.status} />
                          <span className="text-xs font-medium capitalize text-muted-fg">
                            {formatDateSpanish(appt.appointment_date)}
                          </span>
                          <span className="text-xs font-semibold text-fg">
                            {formatTime12h(appt.start_time)} –{" "}
                            {formatTime12h(appt.end_time)}
                          </span>
                        </div>

                        <h3 className="text-sm sm:text-base font-semibold text-fg">
                          {appt.main_service_name}
                        </h3>

                        {Array.isArray(appt.addons) && appt.addons.length > 0 && (
                          <p className="text-xs text-muted-fg">
                            Adicionales:{" "}
                            {appt.addons
                              .map((a) =>
                                a.quantity > 1
                                  ? `${a.name} × ${a.quantity}`
                                  : a.name
                              )
                              .join(", ")}
                          </p>
                        )}

                        {appt.notes && (
                          <p className="text-xs italic text-muted-fg">
                            “{appt.notes}”
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border/50 pt-3 sm:border-0 sm:pt-0 sm:flex-col sm:items-end">
                        <div className="sm:text-right">
                          <p className="text-base sm:text-lg font-semibold text-fg">
                            {formatCurrency(
                              Number(appt.total_price),
                              settings.currency_code,
                              settings.currency_locale
                            )}
                          </p>
                          <p className="text-[11px] text-muted-fg">
                            {formatDuration(appt.total_duration_minutes)}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {appt.status === "confirmed" && (
                            <AddToCalendarButton
                              compact
                              event={{
                                id: appt.id,
                                brandName: settings.brand_name,
                                appointmentDate: appt.appointment_date,
                                startTime: appt.start_time,
                                endTime: appt.end_time,
                                mainServiceName: appt.main_service_name,
                                addons: Array.isArray(appt.addons)
                                  ? appt.addons
                                  : [],
                                totalDurationMinutes:
                                  appt.total_duration_minutes,
                                totalPrice: Number(appt.total_price),
                                currencyCode: settings.currency_code,
                                currencyLocale: settings.currency_locale,
                                notes: appt.notes,
                                timezone:
                                  settings.studio_timezone || "America/Bogota",
                                perspective: "client",
                              }}
                            />
                          )}

                          {appt.status === "cancelled" && (
                            <button
                              type="button"
                              onClick={() => handleStartReschedule(appt)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-[11px] font-semibold text-accent-fg shadow-2xs hover:opacity-90 transition cursor-pointer"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              Reagendar
                            </button>
                          )}

                          {canCancel && (
                            <button
                              type="button"
                              disabled={cancellingId === appt.id}
                              onClick={() => handleCancelOwn(appt.id)}
                              className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-[11px] font-medium text-rose-800 hover:bg-rose-100 transition disabled:opacity-50 cursor-pointer"
                            >
                              {cancellingId === appt.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <XCircle className="h-3.5 w-3.5" />
                              )}
                              Cancelar
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Minimalist Sticky Mobile Bottom Booking Bar */}
      {activeTab === "book" && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-accent/25 bg-surface/95 px-4 py-3 shadow-2xl backdrop-blur-md lg:hidden">
          <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-muted-fg truncate">
                {selectedSlotObj
                  ? `${selectedDate} · ${selectedSlotObj.startLabel}`
                  : `${formatDuration(totalDuration)} · Elige horario`}
              </p>
              <p className="font-display text-2xl font-semibold leading-none text-accent">
                {formatCurrency(
                  totalPrice,
                  settings.currency_code,
                  settings.currency_locale
                )}
              </p>
            </div>
            <button
              type="button"
              disabled={!selectedMain || isPending}
              onClick={() => {
                if (!selectedStartTime) {
                  slotsSectionRef.current?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  });
                } else {
                  handleBookAppointment();
                }
              }}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-accent px-5 py-2.5 text-xs font-semibold text-accent-fg shadow-sm disabled:opacity-45 cursor-pointer"
            >
              {isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {selectedStartTime ? "Confirmar cita" : "Elegir horario"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
