"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Award,
  Ban,
  Cake,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  FileText,
  Gift,
  History,
  Loader2,
  LogOut,
  Menu,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Tag,
  User,
  Wallet,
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
  getNowInTimezone,
  isWorkingDay,
} from "@/lib/availability";
import { formatCurrency, formatDuration } from "@/lib/themes";
import {
  formatMainServicesSummary,
  sortServicesList,
} from "@/lib/service-sort";
import { getColombianHoliday } from "@/lib/colombian-holidays";
import {
  computeClientLoyaltySummary,
  resolveLoyaltyConfig,
} from "@/lib/loyalty";
import { BrandMark } from "@/components/BrandMark";
import { StatusBadge } from "@/components/StatusBadge";
import { AddToCalendarButton } from "@/components/AddToCalendarButton";
import { BirthdayModal } from "@/components/BirthdayModal";
import { PushNotificationToggle } from "@/components/PushNotificationToggle";
import {
  cancelOwnAppointmentAction,
  createAppointmentAction,
  updateOwnAppointmentAction,
  updateOwnProfileAction,
  validatePromoCodeAction,
} from "@/app/reservar/actions";
import type {
  Appointment,
  AppointmentAddon,
  BlockedDate,
  BusySlot,
  Profile,
  Service,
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

interface RecentSelection {
  key: string;
  lastDate: string;
  mainMap: Record<string, number>;
  addonMap: Record<string, number>;
  mainItems: { service: Service; quantity: number }[];
  addonItems: { service: Service; quantity: number }[];
  totalDuration: number;
  totalPrice: number;
  notes: string;
  title: string;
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
  const sortMode = settings.service_sort_mode ?? "price_desc";

  const [activeTab, setActiveTab] = useState<"book" | "history">(initialTab);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const slotsSectionRef = useRef<HTMLElement>(null);

  const [services, setServices] = useState<Service[]>(initialServices);
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>(
    initialBlockedDates
  );
  const [appointments, setAppointments] = useState<Appointment[]>(
    initialAppointments
  );

  const mainServices = useMemo(
    () =>
      sortServicesList(
        services.filter((s) => s.category === "main" && s.is_active),
        sortMode
      ),
    [services, sortMode]
  );
  const addonServices = useMemo(
    () =>
      sortServicesList(
        services.filter((s) => s.category === "addon" && s.is_active),
        sortMode
      ),
    [services, sortMode]
  );

  const studioTimezone = settings.studio_timezone || "America/Bogota";
  const todayISO = getNowInTimezone(studioTimezone).isoDate;
  const minNoticeHours = Math.max(
    0,
    Number(settings.min_booking_notice_hours ?? 2)
  );
  const maxAdvanceDays = Math.max(
    1,
    Number(settings.max_booking_advance_days ?? 30)
  );
  const minSelectableDateISO = addDaysToISO(
    todayISO,
    Math.floor(minNoticeHours / 24)
  );
  const maxDateISO = addDaysToISO(todayISO, maxAdvanceDays);

  const [mainQuantities, setMainQuantities] = useState<Record<string, number>>(
    {}
  );
  const [addonQuantities, setAddonQuantities] = useState<
    Record<string, number>
  >({});
  const [selectedDate, setSelectedDate] = useState<string>(minSelectableDateISO);
  const [busySlots, setBusySlots] = useState<BusySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState<boolean>(false);
  const [selectedStartTime, setSelectedStartTime] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [selectionBanner, setSelectionBanner] = useState<string | null>(null);
  const [editingAppointment, setEditingAppointment] =
    useState<Appointment | null>(null);

  // Client profile editable state
  const [clientName, setClientName] = useState<string>(profile.full_name || "");
  const [clientPhone, setClientPhone] = useState<string>(profile.phone || "");
  const [clientBirthDate, setClientBirthDate] = useState<string | null>(
    profile.birth_date ?? null
  );
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [profileFormName, setProfileFormName] = useState<string>(
    profile.full_name || ""
  );
  const [profileFormPhone, setProfileFormPhone] = useState<string>(
    profile.phone || ""
  );
  const [profileFormBirth, setProfileFormBirth] = useState<string>(
    profile.birth_date || ""
  );
  const [savingProfile, setSavingProfile] = useState<boolean>(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [copiedPaymentKey, setCopiedPaymentKey] = useState<boolean>(false);

  const [birthdayModalOpen, setBirthdayModalOpen] = useState<boolean>(
    !isAdminUser && !profile.birth_date
  );

  const loyaltySummary = useMemo(() => {
    const cfg = resolveLoyaltyConfig(settings.loyalty_config);
    return computeClientLoyaltySummary({
      appointments,
      profile: {
        birth_date: clientBirthDate,
        manual_stamp_adjustment: profile.manual_stamp_adjustment,
        loyalty_rewards_redeemed: profile.loyalty_rewards_redeemed,
      },
      config: cfg,
      services,
      todayISO,
      currencyCode: settings.currency_code,
      currencyLocale: settings.currency_locale,
    });
  }, [
    appointments,
    clientBirthDate,
    profile.manual_stamp_adjustment,
    profile.loyalty_rewards_redeemed,
    settings.loyalty_config,
    settings.currency_code,
    settings.currency_locale,
    services,
    todayISO,
  ]);

  // Promo / voucher code state
  const [promoCodeInput, setPromoCodeInput] = useState<string>("");
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    title: string;
    discountAmount: number;
    discountLabel: string;
  } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [validatingPromo, setValidatingPromo] = useState<boolean>(false);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  // Keep tab synced when navigating via push notification (?tab=history)
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const colombianHoliday = useMemo(
    () => getColombianHoliday(selectedDate),
    [selectedDate]
  );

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
        { event: "*", schema: "public", table: "public_blocked_dates" },
        async () => {
          const { data } = await supabase
            .from("public_blocked_dates")
            .select(
              "id, blocked_date, start_time, end_time, reason, show_reason_to_client, created_at"
            )
            .order("blocked_date", { ascending: true });
          if (data) {
            setBlockedDates(
              (data as BlockedDate[]).map((b) => ({
                ...b,
                created_by: null,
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
    return selectedDate > maxDateISO;
  }, [maxDateISO, selectedDate]);

  const selectedMainList = useMemo(() => {
    return mainServices
      .map((service) => ({
        service,
        quantity: mainQuantities[service.id] ?? 0,
      }))
      .filter((item) => item.quantity > 0);
  }, [mainServices, mainQuantities]);

  const selectedAddonsList = useMemo(() => {
    return addonServices
      .map((addon) => ({
        service: addon,
        quantity: addonQuantities[addon.id] ?? 0,
      }))
      .filter((item) => item.quantity > 0);
  }, [addonServices, addonQuantities]);

  const allSelectedItems = useMemo(() => {
    return [
      ...selectedMainList.map((i) => ({ ...i, isAddon: false })),
      ...selectedAddonsList.map((i) => ({ ...i, isAddon: true })),
    ];
  }, [selectedMainList, selectedAddonsList]);

  const totalDuration = useMemo(() => {
    return allSelectedItems.reduce(
      (sum, item) => sum + item.service.duration_minutes * item.quantity,
      0
    );
  }, [allSelectedItems]);

  const subtotalPrice = useMemo(() => {
    return allSelectedItems.reduce(
      (sum, item) => sum + Number(item.service.price) * item.quantity,
      0
    );
  }, [allSelectedItems]);

  const discountAmount = useMemo(() => {
    if (!appliedPromo) return 0;
    return Math.min(subtotalPrice, Math.max(0, appliedPromo.discountAmount));
  }, [appliedPromo, subtotalPrice]);

  const totalPrice = Math.max(0, subtotalPrice - discountAmount);

  // Recent unique service selections requested by this client (up to 3)
  const recentSelections = useMemo<RecentSelection[]>(() => {
    const mainById = new Map(mainServices.map((s) => [s.id, s]));
    const addonById = new Map(addonServices.map((s) => [s.id, s]));
    const seen = new Set<string>();
    const list: RecentSelection[] = [];

    for (const appt of appointments) {
      if (list.length >= 3) break;

      const mainMap: Record<string, number> = {};
      if (
        Array.isArray(appt.selected_services) &&
        appt.selected_services.length > 0
      ) {
        for (const item of appt.selected_services) {
          if (mainById.has(item.id)) {
            mainMap[item.id] =
              (mainMap[item.id] ?? 0) + Math.max(1, item.quantity || 1);
          }
        }
      } else if (appt.main_service_id && mainById.has(appt.main_service_id)) {
        mainMap[appt.main_service_id] = 1;
      }

      const mainItems = Object.entries(mainMap)
        .map(([id, quantity]) => ({ service: mainById.get(id)!, quantity }))
        .filter((i) => Boolean(i.service));

      if (mainItems.length === 0) continue;

      const addonMap: Record<string, number> = {};
      if (Array.isArray(appt.addons)) {
        for (const a of appt.addons) {
          if (addonById.has(a.id)) {
            addonMap[a.id] = (addonMap[a.id] ?? 0) + Math.max(1, a.quantity || 1);
          }
        }
      }

      const addonItems = Object.entries(addonMap)
        .map(([id, quantity]) => ({ service: addonById.get(id)!, quantity }))
        .filter((i) => Boolean(i.service));

      const signature = [
        ...mainItems
          .map((i) => `m:${i.service.id}:${i.quantity}`)
          .sort(),
        ...addonItems
          .map((i) => `a:${i.service.id}:${i.quantity}`)
          .sort(),
      ].join("|");

      if (seen.has(signature)) continue;
      seen.add(signature);

      const dur =
        mainItems.reduce(
          (sum, i) => sum + i.service.duration_minutes * i.quantity,
          0
        ) +
        addonItems.reduce(
          (sum, i) => sum + i.service.duration_minutes * i.quantity,
          0
        );
      const prc =
        mainItems.reduce(
          (sum, i) => sum + Number(i.service.price) * i.quantity,
          0
        ) +
        addonItems.reduce(
          (sum, i) => sum + Number(i.service.price) * i.quantity,
          0
        );

      const title = formatMainServicesSummary(
        mainItems.map((i) => ({
          id: i.service.id,
          name: i.service.name,
          quantity: i.quantity,
          unit_price: Number(i.service.price),
          unit_duration: i.service.duration_minutes,
        }))
      );

      list.push({
        key: `${appt.id}:${signature}`,
        lastDate: appt.appointment_date,
        mainMap,
        addonMap,
        mainItems,
        addonItems,
        totalDuration: dur,
        totalPrice: prc,
        notes: appt.notes ?? "",
        title,
      });
    }

    return list;
  }, [appointments, mainServices, addonServices]);

  const effectiveBusySlots = useMemo(() => {
    if (
      !editingAppointment ||
      editingAppointment.appointment_date !== selectedDate
    ) {
      return busySlots;
    }
    // Exclude the client's own currently-edited slot so they can keep the same time
    let skipped = false;
    return busySlots.filter((slot) => {
      if (
        !skipped &&
        slot.start_time === editingAppointment.start_time &&
        slot.end_time === editingAppointment.end_time
      ) {
        skipped = true;
        return false;
      }
      return true;
    });
  }, [busySlots, editingAppointment, selectedDate]);

  const availableSlots = useMemo(() => {
    return computeAvailableSlots({
      selectedDate,
      totalDurationMinutes: totalDuration,
      busySlots: effectiveBusySlots,
      blockedTimeSlots: partialBlockedSlots,
      workingDays: settings.working_days,
      workStartTime: settings.work_start_time,
      workEndTime: settings.work_end_time,
      intervalMinutes: settings.slot_interval_minutes,
      isBlockedDate: Boolean(fullDayBlockedRecord),
      minNoticeHours,
      maxAdvanceDays,
      bypassNoticeLimits: false,
      timezone: studioTimezone,
    });
  }, [
    selectedDate,
    totalDuration,
    effectiveBusySlots,
    partialBlockedSlots,
    settings.working_days,
    settings.work_start_time,
    settings.work_end_time,
    settings.slot_interval_minutes,
    fullDayBlockedRecord,
    minNoticeHours,
    maxAdvanceDays,
    studioTimezone,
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

  function updateMainQuantity(serviceId: string, delta: number) {
    setMainQuantities((prev) => {
      const current = prev[serviceId] ?? 0;
      const next = Math.max(0, Math.min(10, current + delta));
      return { ...prev, [serviceId]: next };
    });
  }

  function updateAddonQuantity(service: Service, delta: number) {
    setAddonQuantities((prev) => {
      const current = prev[service.id] ?? 0;
      const next = Math.max(0, Math.min(10, current + delta));
      return { ...prev, [service.id]: next };
    });
  }

  function applyRecentSelection(sel: RecentSelection) {
    setMainQuantities(sel.mainMap);
    setAddonQuantities(sel.addonMap);
    setNotes(sel.notes);
    setSelectedDate(minSelectableDateISO);
    setSelectedStartTime("");
    setSelectionBanner(
      `Selección cargada (${sel.title}) · Elige tu fecha y horario disponible.`
    );
    setFeedback(null);
    setTimeout(() => {
      slotsSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 100);
  }

  async function handleCopyPaymentKey() {
    const keyText = (settings.payment_key || "").trim();
    if (!keyText) return;
    try {
      await navigator.clipboard.writeText(keyText);
      setCopiedPaymentKey(true);
      setTimeout(() => setCopiedPaymentKey(false), 2500);
    } catch {
      try {
        const input = document.createElement("textarea");
        input.value = keyText;
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
        setCopiedPaymentKey(true);
        setTimeout(() => setCopiedPaymentKey(false), 2500);
      } catch {
        setFeedback({
          type: "error",
          message: `No pudimos copiar automáticamente. Llave: ${keyText}`,
        });
      }
    }
  }

  function openProfileModal() {
    setProfileFormName(clientName);
    setProfileFormPhone(clientPhone);
    setProfileFormBirth(clientBirthDate || "");
    setProfileError(null);
    setProfileModalOpen(true);
  }

  async function handleSaveOwnProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileError(null);
    setSavingProfile(true);
    const res = await updateOwnProfileAction({
      full_name: profileFormName,
      phone: profileFormPhone,
      birth_date: !clientBirthDate ? profileFormBirth || null : undefined,
    });
    setSavingProfile(false);
    if (!res.ok) {
      setProfileError(res.error);
      return;
    }
    setClientName(res.profile.full_name || "");
    setClientPhone(res.profile.phone || "");
    if (res.profile.birth_date) {
      setClientBirthDate(res.profile.birth_date);
    }
    setProfileModalOpen(false);
    setFeedback({
      type: "success",
      message: "¡Tu perfil fue actualizado correctamente!",
    });
  }

  async function handleApplyPromoCode(
    codeOverride?: string,
    overrideSubtotal?: number,
    overrideServiceIds?: string[]
  ) {
    const raw = (codeOverride ?? promoCodeInput).trim().toUpperCase();
    if (!raw) {
      setAppliedPromo(null);
      setPromoError(null);
      return;
    }
    setValidatingPromo(true);
    setPromoError(null);
    const ids =
      overrideServiceIds ?? [
        ...selectedMainList.map((i) => i.service.id),
        ...selectedAddonsList.map((i) => i.service.id),
      ];
    const effectiveSub =
      typeof overrideSubtotal === "number" ? overrideSubtotal : subtotalPrice;
    const res = await validatePromoCodeAction(raw, effectiveSub, ids);
    if (!res.ok) {
      setAppliedPromo(null);
      setPromoError(res.error);
    } else {
      setPromoCodeInput(res.code);
      setAppliedPromo({
        code: res.code,
        title: res.title,
        discountAmount: res.discountAmount,
        discountLabel: res.discountLabel,
      });
      setPromoError(null);
    }
    setValidatingPromo(false);
  }

  async function handleRedeemStampReward() {
    const rewardSvc = loyaltySummary.rewardService;
    let nextSubtotal = subtotalPrice;
    const nextIds = [
      ...selectedMainList.map((i) => i.service.id),
      ...selectedAddonsList.map((i) => i.service.id),
    ];

    // If reward is a specific free service, auto-add it to the booking if not selected yet!
    if (rewardSvc && !nextIds.includes(rewardSvc.id)) {
      if (rewardSvc.category === "main") {
        setMainQuantities((p) => ({ ...p, [rewardSvc.id]: 1 }));
      } else {
        setAddonQuantities((p) => ({ ...p, [rewardSvc.id]: 1 }));
      }
      nextSubtotal += Number(rewardSvc.price);
      nextIds.push(rewardSvc.id);
    }

    if (nextSubtotal <= 0) {
      setFeedback({
        type: "error",
        message: "Selecciona primero al menos un servicio para aplicar tu premio de sellos.",
      });
      return;
    }

    await handleApplyPromoCode("CLUB-SELLOS", nextSubtotal, nextIds);
  }

  function renderPaymentKeyCard(compact = false) {
    const keyText = (settings.payment_key || "").trim();
    if (!keyText) return null;
    const labelText = (settings.payment_key_label || "Llave de pago").trim();
    const noteText = (settings.payment_instructions || "").trim();

    return (
      <div
        className={`min-w-0 max-w-full overflow-hidden rounded-2xl border border-accent/35 bg-accent/8 ${
          compact ? "p-3" : "p-3.5 sm:p-4"
        } space-y-2`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Wallet className="h-4 w-4 shrink-0 text-accent" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-accent truncate">
                {labelText}
              </p>
              <p className="font-mono text-sm font-bold text-fg break-all">
                {keyText}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleCopyPaymentKey}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              copiedPaymentKey
                ? "bg-emerald-600 text-white"
                : "bg-accent text-accent-fg hover:opacity-90"
            }`}
          >
            {copiedPaymentKey ? (
              <>
                <Check className="h-3.5 w-3.5" />
                ¡Copiada!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copiar llave
              </>
            )}
          </button>
        </div>
        {noteText && (
          <p className="text-[11px] text-muted-fg leading-snug">{noteText}</p>
        )}
      </div>
    );
  }

  function handleStartModifyAppointment(appt: Appointment) {
    const restoredMain: Record<string, number> = {};
    if (
      Array.isArray(appt.selected_services) &&
      appt.selected_services.length > 0
    ) {
      for (const item of appt.selected_services) {
        if (mainServices.some((s) => s.id === item.id)) {
          restoredMain[item.id] = Math.max(1, item.quantity || 1);
        }
      }
    } else if (
      appt.main_service_id &&
      mainServices.some((s) => s.id === appt.main_service_id)
    ) {
      restoredMain[appt.main_service_id] = 1;
    }
    if (Object.keys(restoredMain).length === 0 && mainServices[0]) {
      restoredMain[mainServices[0].id] = 1;
    }

    const restoredAddons: Record<string, number> = {};
    if (Array.isArray(appt.addons)) {
      for (const a of appt.addons) {
        if (addonServices.some((s) => s.id === a.id)) {
          restoredAddons[a.id] = Math.max(1, a.quantity || 1);
        }
      }
    }

    setEditingAppointment(appt);
    setMainQuantities(restoredMain);
    setAddonQuantities(restoredAddons);
    setNotes(appt.notes ?? "");
    setSelectedDate(
      appt.appointment_date >= minSelectableDateISO
        ? appt.appointment_date
        : minSelectableDateISO
    );
    setSelectedStartTime("");
    setPromoCodeInput(appt.promo_code ?? "");
    setAppliedPromo(null);
    setPromoError(null);
    setSelectionBanner(null);
    setFeedback(null);
    setActiveTab("book");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEditingAppointment() {
    setEditingAppointment(null);
    setSelectedStartTime("");
  }

  function handleStartReschedule(appt: Appointment) {
    setEditingAppointment(null);
    const restoredMain: Record<string, number> = {};
    if (
      Array.isArray(appt.selected_services) &&
      appt.selected_services.length > 0
    ) {
      for (const item of appt.selected_services) {
        if (mainServices.some((s) => s.id === item.id)) {
          restoredMain[item.id] = Math.max(1, item.quantity || 1);
        }
      }
    } else if (
      appt.main_service_id &&
      mainServices.some((s) => s.id === appt.main_service_id)
    ) {
      restoredMain[appt.main_service_id] = 1;
    }
    if (Object.keys(restoredMain).length === 0 && mainServices[0]) {
      restoredMain[mainServices[0].id] = 1;
    }

    const restoredAddons: Record<string, number> = {};
    if (Array.isArray(appt.addons)) {
      for (const a of appt.addons) {
        if (addonServices.some((s) => s.id === a.id)) {
          restoredAddons[a.id] = Math.max(1, a.quantity || 1);
        }
      }
    }

    setMainQuantities(restoredMain);
    setAddonQuantities(restoredAddons);
    setNotes(appt.notes ?? "");
    setSelectedDate(minSelectableDateISO);
    setSelectedStartTime("");
    setSelectionBanner(
      `Reagendando ${appt.main_service_name} · Elige tu nueva fecha y horario disponible.`
    );
    setFeedback(null);
    setActiveTab("book");
    setTimeout(() => {
      slotsSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 100);
  }

  function handleBookAppointment() {
    if (selectedMainList.length === 0 || !selectedStartTime) return;
    setFeedback(null);

    startTransition(async () => {
      if (editingAppointment) {
        const res = await updateOwnAppointmentAction({
          appointmentId: editingAppointment.id,
          mainServices: selectedMainList.map((item) => ({
            id: item.service.id,
            quantity: item.quantity,
          })),
          addons: selectedAddonsList.map((item) => ({
            id: item.service.id,
            quantity: item.quantity,
          })),
          appointmentDate: selectedDate,
          startTime: selectedStartTime,
          notes,
          promoCode: appliedPromo?.code ?? promoCodeInput,
        });

        if (!res.ok) {
          setFeedback({ type: "error", message: res.error });
          return;
        }

        setAppointments((prev) =>
          prev.map((a) => (a.id === res.appointment.id ? res.appointment : a))
        );
        setEditingAppointment(null);
        setSelectedStartTime("");
        setAppliedPromo(null);
        setPromoCodeInput("");
        setSelectionBanner(null);
        setFeedback({
          type: "success",
          message: `¡Reserva modificada para el ${formatDateSpanish(
            res.appointment.appointment_date
          )} a las ${formatTime12h(
            res.appointment.start_time
          )}! Fue enviada nuevamente al estudio para su confirmación.`,
        });
        setActiveTab("history");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      const result = await createAppointmentAction({
        mainServices: selectedMainList.map((item) => ({
          id: item.service.id,
          quantity: item.quantity,
        })),
        addons: selectedAddonsList.map((item) => ({
          id: item.service.id,
          quantity: item.quantity,
        })),
        appointmentDate: selectedDate,
        startTime: selectedStartTime,
        notes,
        promoCode: appliedPromo?.code ?? undefined,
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
      setAppliedPromo(null);
      setPromoCodeInput("");
      setSelectionBanner(null);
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

  function renderItemizedBreakdown() {
    if (allSelectedItems.length === 0) {
      return (
        <p className="rounded-xl border border-dashed border-border py-4 text-center text-xs text-muted-fg">
          Selecciona al menos un servicio para ver el desglose total.
        </p>
      );
    }

    return (
      <div className="space-y-3">
        <div className="divide-y divide-border/60 rounded-2xl border border-border/80 bg-bg/35 px-3">
          {allSelectedItems.map(({ service, quantity, isAddon }) => {
            const lineDuration = service.duration_minutes * quantity;
            const linePrice = Number(service.price) * quantity;
            return (
              <div
                key={`${isAddon ? "a" : "m"}-${service.id}`}
                className="flex items-start justify-between gap-2 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-fg leading-snug">
                    {service.name}
                    {quantity > 1 && (
                      <span className="ml-1.5 rounded-full bg-accent/15 px-1.5 py-0.5 text-[10px] font-bold text-accent">
                        × {quantity}
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 text-[11px] text-muted-fg">
                    {isAddon ? "Adicional · " : "Servicio · "}
                    {formatDuration(lineDuration)}
                    {quantity > 1 &&
                      ` (${formatDuration(service.duration_minutes)} c/u)`}
                  </p>
                </div>
                <span className="shrink-0 font-semibold text-fg">
                  {formatCurrency(
                    linePrice,
                    settings.currency_code,
                    settings.currency_locale
                  )}
                </span>
              </div>
            );
          })}
        </div>

        {/* Required Availability Box */}
        <div className="rounded-2xl border border-accent/30 bg-accent/8 px-3.5 py-2.5 space-y-1 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-fg font-medium">
              Disponibilidad requerida
            </span>
            <span className="inline-flex items-center gap-1 font-semibold text-accent">
              <Clock className="h-3.5 w-3.5" />
              {formatDuration(totalDuration)} continuos
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-fg">Fecha y horario</span>
            <span className="font-medium text-right text-fg">
              {selectedSlotObj
                ? `${selectedDate} · ${selectedSlotObj.startLabel} – ${selectedSlotObj.endLabel}`
                : `${selectedDate} · Elige bloque`}
            </span>
          </div>
        </div>

        {/* Promo / Voucher Code Input */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Tag className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-fg" />
              <input
                type="text"
                value={promoCodeInput}
                onChange={(e) => {
                  setPromoCodeInput(e.target.value.toUpperCase());
                  if (appliedPromo) setAppliedPromo(null);
                  if (promoError) setPromoError(null);
                }}
                placeholder="Código de bono o descuento"
                className="w-full rounded-xl border border-border bg-bg/50 py-2 pl-8 pr-2.5 text-xs uppercase tracking-wider text-fg placeholder:normal-case placeholder:tracking-normal focus:border-accent focus:outline-none"
              />
            </div>
            <button
              type="button"
              disabled={validatingPromo || !promoCodeInput.trim()}
              onClick={() => handleApplyPromoCode()}
              className="shrink-0 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-xs font-semibold text-accent hover:bg-accent hover:text-accent-fg transition disabled:opacity-45 cursor-pointer"
            >
              {validatingPromo ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                "Aplicar"
              )}
            </button>
          </div>
          {promoError && (
            <p className="text-[11px] text-rose-700">{promoError}</p>
          )}
          {appliedPromo && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-[11px] text-emerald-900">
              <span className="truncate font-medium">
                ✓ {appliedPromo.code} ({appliedPromo.discountLabel})
              </span>
              <span className="shrink-0 font-bold">
                -
                {formatCurrency(
                  discountAmount,
                  settings.currency_code,
                  settings.currency_locale
                )}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden pb-24 lg:pb-0">
      <div className="h-1.5 w-full bg-gradient-to-r from-primary via-accent to-accent/70" />
      {/* Minimalist Responsive Header */}
      <header className="sticky top-0 z-30 border-b border-accent/20 bg-bg/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-3.5">
          <BrandMark settings={settings} size="sm" />

          {/* Desktop Controls */}
          <div className="hidden sm:flex items-center gap-3">
            <PushNotificationToggle
              onFeedback={(type, message) => setFeedback({ type, message })}
            />
            {!clientBirthDate && !isAdminUser && (
              <button
                type="button"
                onClick={() => setBirthdayModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent hover:bg-accent hover:text-accent-fg transition cursor-pointer"
              >
                <Cake className="h-3.5 w-3.5" />
                Mi cumpleaños
              </button>
            )}
            {isAdminUser && (
              <Link
                href="/admin"
                className="inline-flex items-center gap-1.5 rounded-full border border-accent/50 bg-accent/10 px-3.5 py-1.5 text-xs font-medium text-fg hover:bg-accent/20 transition"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-accent" />
                Panel Admin
              </Link>
            )}
            <button
              type="button"
              onClick={openProfileModal}
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:border-accent hover:text-accent transition cursor-pointer"
            >
              <User className="h-3.5 w-3.5 text-accent" />
              Mi perfil
            </button>
            <Link
              href="/privacidad"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted-fg hover:border-accent hover:text-accent transition"
            >
              <FileText className="h-3.5 w-3.5 text-accent" />
              Privacidad
            </Link>
            <div className="text-right">
              <p className="text-sm font-medium text-fg leading-tight">
                {clientName || "Clienta"}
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
          <div ref={mobileMenuRef} className="relative flex items-center gap-1.5 sm:hidden">
            <PushNotificationToggle
              compact
              onFeedback={(type, message) => setFeedback({ type, message })}
            />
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
                    {clientName || "Clienta"}
                  </p>
                  <p className="text-[11px] text-muted-fg truncate">
                    {profile.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    openProfileModal();
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-fg hover:bg-accent/10 hover:text-accent cursor-pointer"
                >
                  <User className="h-3.5 w-3.5 text-accent" />
                  Editar mi perfil
                </button>
                <Link
                  href="/privacidad"
                  onClick={() => setMobileMenuOpen(false)}
                  className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-fg hover:bg-accent/10 hover:text-accent"
                >
                  <FileText className="h-3.5 w-3.5 text-accent" />
                  Política de privacidad
                </Link>
                {!clientBirthDate && !isAdminUser && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setBirthdayModalOpen(true);
                    }}
                    className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-accent hover:bg-accent/10 cursor-pointer"
                  >
                    <Cake className="h-3.5 w-3.5" />
                    Agregar mi cumpleaños
                  </button>
                )}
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
              Hola, {clientName?.split(" ")[0] || "bienvenida"}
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

        {/* Editing Existing Reservation Warning Banner */}
        {editingAppointment && activeTab === "book" && (
          <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-amber-400 bg-amber-50 px-4 py-3 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-2">
              <Edit3 className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Modificando tu cita del{" "}
                  <span className="capitalize">
                    {formatDateSpanish(editingAppointment.appointment_date)}
                  </span>{" "}
                  ({formatTime12h(editingAppointment.start_time)})
                </p>
                <p className="opacity-90">
                  Al guardar los cambios, tu reserva volverá a estado{" "}
                  <strong>Pendiente por confirmar</strong> y se enviará
                  nuevamente al estudio para confirmación.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={cancelEditingAppointment}
              className="self-start sm:self-center shrink-0 rounded-full border border-amber-400 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-100 cursor-pointer"
            >
              Cancelar modificación
            </button>
          </div>
        )}

        {/* Context Banner (Repeat Selection / Reschedule) */}
        {selectionBanner && activeTab === "book" && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 text-xs text-fg">
            <div className="flex items-center gap-2">
              <RefreshCw className="h-4 w-4 text-accent shrink-0" />
              <span>{selectionBanner}</span>
            </div>
            <button
              type="button"
              onClick={() => setSelectionBanner(null)}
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
          <div className="mt-6 grid grid-cols-1 gap-6 lg:mt-8 lg:grid-cols-12 lg:gap-8 min-w-0">
            {/* Left column: Club AMELIA Loyalty, Recent Selections, Multi-Services, Addons, Date & Slots */}
            <div className="min-w-0 space-y-5 sm:space-y-7 lg:col-span-8">
              {/* Club AMELIA: Digital Stamps & Tiered Birthday Card */}
              {(loyaltySummary.config.stampsEnabled ||
                loyaltySummary.config.birthdayEnabled) && (
                <section className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-accent/35 bg-surface p-4 sm:p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                        <Award className="h-3.5 w-3.5" />
                        Club {settings.brand_name} · Fidelidad
                      </p>
                      <h2 className="font-display text-lg sm:text-xl font-semibold text-fg">
                        Tus sellos y beneficios exclusivos
                      </h2>
                    </div>
                    {loyaltySummary.currentBirthdayTier &&
                      loyaltySummary.config.birthdayEnabled && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-accent/35 bg-accent/10 px-3 py-1 text-[11px] font-semibold text-accent">
                          <Sparkles className="h-3 w-3" />
                          Nivel {loyaltySummary.currentBirthdayTier.name}
                        </span>
                      )}
                  </div>

                  {/* Digital Stamp Card */}
                  {loyaltySummary.config.stampsEnabled && (
                    <div className="rounded-2xl border border-border bg-bg/45 p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-fg">
                          Tarjeta de Sellos ({loyaltySummary.currentCycleStamps}/
                          {loyaltySummary.config.stampsRequired})
                        </span>
                        <span className="text-[11px] text-accent font-semibold">
                          Premio: {loyaltySummary.config.rewardTitle}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {Array.from({
                          length: Math.min(12, loyaltySummary.config.stampsRequired),
                        }).map((_, idx) => {
                          const filled = idx < loyaltySummary.currentCycleStamps;
                          const isGoal =
                            idx ===
                            Math.min(12, loyaltySummary.config.stampsRequired) - 1;
                          return (
                            <div
                              key={idx}
                              className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full border text-xs font-bold transition ${
                                filled
                                  ? "border-accent bg-accent text-accent-fg shadow-2xs"
                                  : isGoal
                                  ? "border-dashed border-accent bg-accent/10 text-accent"
                                  : "border-border bg-surface text-muted-fg"
                              }`}
                            >
                              {filled ? (
                                <Check className="h-3.5 w-3.5" />
                              ) : isGoal ? (
                                <Gift className="h-3.5 w-3.5" />
                              ) : (
                                idx + 1
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <p className="text-[11px] text-muted-fg">
                          {loyaltySummary.hasUnlockedStampReward
                            ? `¡Completaste tus ${loyaltySummary.config.stampsRequired} sellos! Ya puedes canjear tu premio.`
                            : `Te ${
                                loyaltySummary.stampsRemaining === 1
                                  ? "falta 1 cita completada"
                                  : `faltan ${loyaltySummary.stampsRemaining} citas completadas`
                              } en los últimos ${
                                loyaltySummary.config.stampsWindowDays
                              } días.`}
                        </p>

                        {loyaltySummary.hasUnlockedStampReward && (
                          <button
                            type="button"
                            disabled={validatingPromo}
                            onClick={handleRedeemStampReward}
                            className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 cursor-pointer"
                          >
                            <Gift className="h-3.5 w-3.5" />
                            Canjear mi premio
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Tiered Birthday Benefit */}
                  {loyaltySummary.config.birthdayEnabled && (
                    <div className="flex flex-col gap-2 rounded-2xl border border-border bg-bg/45 p-3.5 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-0.5 text-xs">
                        <p className="font-semibold text-fg flex items-center gap-1.5">
                          <Cake className="h-3.5 w-3.5 text-accent" />
                          Beneficio de Cumpleaños (últimos{" "}
                          {loyaltySummary.config.birthdayWindowMonths} meses:{" "}
                          {loyaltySummary.completedInBirthdayWindow}{" "}
                          {loyaltySummary.completedInBirthdayWindow === 1
                            ? "cita"
                            : "citas"}
                          )
                        </p>
                        <p className="text-[11px] text-muted-fg">
                          {loyaltySummary.currentBirthdayTier &&
                          loyaltySummary.currentBirthdayTier.discountValue > 0
                            ? `Tu nivel actual (${loyaltySummary.currentBirthdayTier.name}) te da ${
                                loyaltySummary.currentBirthdayTier
                                  .discountType === "percentage"
                                  ? `${loyaltySummary.currentBirthdayTier.discountValue}%`
                                  : formatCurrency(
                                      loyaltySummary.currentBirthdayTier
                                        .discountValue,
                                      settings.currency_code,
                                      settings.currency_locale
                                    )
                              } de descuento en tu mes de cumpleaños.`
                            : "Completa más citas para desbloquear tu descuento de cumpleaños."}
                          {loyaltySummary.nextBirthdayTier &&
                            ` Te faltan ${loyaltySummary.visitsToNextBirthdayTier} citas para subir a ${loyaltySummary.nextBirthdayTier.name} (${
                              loyaltySummary.nextBirthdayTier.discountType ===
                              "percentage"
                                ? `${loyaltySummary.nextBirthdayTier.discountValue}%`
                                : formatCurrency(
                                    loyaltySummary.nextBirthdayTier.discountValue,
                                    settings.currency_code,
                                    settings.currency_locale
                                  )
                            }).`}
                        </p>
                      </div>

                      {loyaltySummary.canRedeemBirthdayTier && (
                        <button
                          type="button"
                          disabled={validatingPromo || subtotalPrice <= 0}
                          onClick={() => handleApplyPromoCode("CLUB-CUMPLE")}
                          className="shrink-0 inline-flex items-center justify-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-fg hover:opacity-90 disabled:opacity-45 cursor-pointer"
                        >
                          <Cake className="h-3.5 w-3.5" />
                          Usar mi descuento de cumpleaños
                        </button>
                      )}
                    </div>
                  )}
                </section>
              )}

              {/* Recent Requested Services Quick-Repeat Section (Horizontal Scroll) */}
              {recentSelections.length > 0 && (
                <section className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-accent/30 bg-surface p-4 sm:p-5 shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                        <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                        Tus últimos servicios solicitados
                      </span>
                      <p className="text-xs text-muted-fg mt-0.5">
                        Vuelve a reservar tu misma selección en un toque.
                      </p>
                    </div>
                    {recentSelections.length > 1 && (
                      <span className="inline-flex items-center rounded-full border border-accent/25 bg-accent/8 px-2.5 py-0.5 text-[10px] font-medium text-accent shrink-0">
                        Desliza →
                      </span>
                    )}
                  </div>

                  <div className="flex gap-3 overflow-x-auto pb-2 snap-x snap-mandatory -mx-1 px-1">
                    {recentSelections.map((sel) => (
                      <div
                        key={sel.key}
                        className="flex w-[250px] sm:w-[270px] shrink-0 snap-start flex-col justify-between gap-3 rounded-2xl border border-border bg-bg/40 p-3.5 transition hover:border-accent/60"
                      >
                        <div className="space-y-1 min-w-0">
                          <p className="text-[10px] font-medium uppercase tracking-wider text-muted-fg">
                            Última vez · {sel.lastDate}
                          </p>
                          <p className="text-xs font-semibold text-fg leading-snug break-words">
                            {sel.title}
                          </p>
                          {sel.addonItems.length > 0 && (
                            <p className="text-[11px] text-muted-fg leading-snug break-words">
                              +{" "}
                              {sel.addonItems
                                .map((a) =>
                                  a.quantity > 1
                                    ? `${a.service.name} × ${a.quantity}`
                                    : a.service.name
                                )
                                .join(", ")}
                            </p>
                          )}
                          <p className="pt-1 text-[11px] font-medium text-accent">
                            {formatDuration(sel.totalDuration)} ·{" "}
                            {formatCurrency(
                              sel.totalPrice,
                              settings.currency_code,
                              settings.currency_locale
                            )}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => applyRecentSelection(sel)}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-accent/12 px-3 py-2 text-[11px] font-semibold text-accent transition hover:bg-accent hover:text-accent-fg cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Reservar esta selección
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Step 1: Multiple Main Services + Quantities */}
              <section className="rounded-3xl border border-border bg-surface p-4 sm:p-6 shadow-xs">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                      Paso 1
                    </span>
                    <h2 className="font-display text-xl font-semibold text-fg sm:text-2xl">
                      Elige tus servicios
                    </h2>
                    <p className="mt-0.5 text-xs text-muted-fg">
                      Puedes combinar varios servicios y cantidades en una misma
                      reserva.
                    </p>
                  </div>
                  {selectedMainList.length > 0 && (
                    <span className="rounded-full bg-accent/12 px-3 py-1 text-xs font-semibold text-accent">
                      {selectedMainList.reduce((s, i) => s + i.quantity, 0)}{" "}
                      seleccionado(s)
                    </span>
                  )}
                </div>

                {mainServices.length === 0 ? (
                  <p className="mt-4 text-sm text-muted-fg">
                    Aún no hay servicios activos en el catálogo.
                  </p>
                ) : (
                  <div className="mt-4 grid gap-2.5 sm:gap-3 sm:grid-cols-2">
                    {mainServices.map((service) => {
                      const qty = mainQuantities[service.id] ?? 0;
                      const isSelected = qty > 0;
                      return (
                        <div
                          key={service.id}
                          onClick={() => {
                            if (qty === 0) updateMainQuantity(service.id, 1);
                          }}
                          className={`group flex min-w-0 flex-col justify-between rounded-2xl border p-3.5 sm:p-4 transition ${
                            isSelected
                              ? "border-accent bg-accent/10 ring-2 ring-accent/25 shadow-xs"
                              : "border-border bg-bg/30 hover:border-accent/60 hover:bg-surface-muted/40 cursor-pointer"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-start justify-between gap-2">
                              <p className="min-w-0 break-words font-semibold text-sm text-fg">
                                {service.name}
                              </p>
                              <span className="shrink-0 rounded-full bg-accent/12 px-2.5 py-0.5 text-[11px] font-semibold text-accent border border-accent/25">
                                {formatDuration(service.duration_minutes)}
                              </span>
                            </div>
                            {service.description && (
                              <p className="mt-1 break-words text-xs text-muted-fg leading-relaxed">
                                {service.description}
                              </p>
                            )}
                          </div>

                          <div className="mt-3 flex items-center justify-between gap-2 pt-2 border-t border-border/50">
                            <p className="font-display text-xl font-semibold text-fg">
                              {formatCurrency(
                                Number(service.price),
                                settings.currency_code,
                                settings.currency_locale
                              )}
                            </p>

                            {isSelected ? (
                              <div
                                className="inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-surface p-0.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateMainQuantity(service.id, -1)
                                  }
                                  aria-label={`Quitar ${service.name}`}
                                  className="flex h-7 w-7 items-center justify-center rounded-full bg-bg text-fg border border-border hover:bg-surface-muted cursor-pointer"
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="w-5 text-center text-xs font-bold text-fg">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateMainQuantity(service.id, 1)
                                  }
                                  aria-label={`Agregar otro ${service.name}`}
                                  className="flex h-7 w-7 items-center justify-center rounded-full bg-accent text-accent-fg hover:opacity-90 cursor-pointer"
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  updateMainQuantity(service.id, 1);
                                }}
                                className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:border-accent hover:text-accent transition cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Agregar
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Step 2: Add-ons (with quantity stepper for all addons) */}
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
                            <p className="text-sm font-medium text-fg break-words">
                              {addon.name}
                            </p>
                            {addon.description && (
                              <p className="mt-0.5 text-[11px] text-muted-fg leading-snug break-words">
                                {addon.description}
                              </p>
                            )}
                            <p className="text-xs text-muted-fg">
                              +{formatDuration(addon.duration_minutes)} ·{" "}
                              {formatCurrency(
                                Number(addon.price),
                                settings.currency_code,
                                settings.currency_locale
                              )}
                            </p>
                          </div>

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
                      {totalDuration > 0 && (
                        <>
                          {" "}
                          · Requiere{" "}
                          <strong className="text-fg">
                            {formatDuration(totalDuration)}
                          </strong>
                        </>
                      )}
                      {" "}
                      · Antelación:{" "}
                      {minNoticeHours > 0
                        ? `mín. ${minNoticeHours} h`
                        : "inmediata"}{" "}
                      / máx. {maxAdvanceDays} d
                    </p>
                  </div>

                  <div className="w-full sm:w-52">
                    <div className="relative">
                      <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" />
                      <input
                        type="date"
                        min={minSelectableDateISO}
                        max={maxDateISO}
                        value={selectedDate}
                        onChange={(e) => {
                          const next = e.target.value;
                          if (!next) return;
                          setSelectedDate(
                            next < minSelectableDateISO
                              ? minSelectableDateISO
                              : next
                          );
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
                          Solo se permite agendar hasta con {maxAdvanceDays}{" "}
                          días de anticipación (hasta el {maxDateISO}).
                        </p>
                      </div>
                    </div>
                  ) : colombianHoliday ? (
                    <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs sm:text-sm text-amber-950">
                      <Ban className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                      <div>
                        <p className="font-semibold">
                          Día festivo en Colombia · {colombianHoliday.name}
                        </p>
                        <p className="mt-0.5 text-xs opacity-90">
                          No hay reservas habilitadas para clientas en días
                          festivos. Por favor selecciona otra fecha disponible.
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
                  ) : selectedMainList.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-fg">
                      Primero selecciona al menos un servicio en el Paso 1.
                    </p>
                  ) : availableSlots.length === 0 ? (
                    <div className="rounded-2xl border border-border bg-bg/50 p-5 text-center text-xs sm:text-sm text-muted-fg">
                      No hay bloques libres continuos de{" "}
                      <strong>{formatDuration(totalDuration)}</strong> para esta
                      fecha
                      {minNoticeHours > 0
                        ? ` (recuerda que se requiere mínimo ${minNoticeHours} h de antelación)`
                        : ""}
                      . Prueba otro día.
                    </div>
                  ) : (
                    <div>
                      <p className="mb-3 text-xs text-muted-fg capitalize">
                        {formatDateSpanish(selectedDate)} ·{" "}
                        {availableSlots.length} horario(s) libre(s) para{" "}
                        {formatDuration(totalDuration)}:
                      </p>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                        {availableSlots.map((slot) => {
                          const isChosen = slot.startTime === selectedStartTime;
                          return (
                            <button
                              key={slot.startTime}
                              type="button"
                              onClick={() =>
                                setSelectedStartTime(slot.startTime)
                              }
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

                {/* Mobile Itemized Summary + Notes (shown before sticky bottom bar) */}
                <div className="mt-5 space-y-4 border-t border-border/60 pt-4 lg:hidden">
                  <div>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                      Detalle de tu reserva
                    </p>
                    {renderItemizedBreakdown()}
                  </div>

                  <div>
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

                  {renderPaymentKeyCard(true)}
                </div>
              </section>
            </div>

            {/* Desktop Sticky Itemized Booking Summary */}
            <aside className="hidden lg:block lg:col-span-4">
              <div className="sticky top-24 relative overflow-hidden rounded-3xl border border-accent/35 bg-surface p-6 shadow-md space-y-5">
                <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-primary via-accent to-accent/60" />
                <div className="pt-1">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-accent">
                    Resumen de tu reserva
                  </p>
                  <h3 className="mt-1 font-display text-2xl font-semibold text-fg">
                    Desglose por servicio
                  </h3>
                </div>

                {renderItemizedBreakdown()}

                <div className="flex items-baseline justify-between border-t border-border/70 pt-3">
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

                {renderPaymentKeyCard(true)}

                <button
                  type="button"
                  disabled={
                    selectedMainList.length === 0 ||
                    !selectedStartTime ||
                    isPending
                  }
                  onClick={handleBookAppointment}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-5 py-3.5 text-sm font-semibold text-accent-fg shadow-md shadow-accent/20 transition hover:opacity-92 disabled:opacity-45 cursor-pointer"
                >
                  {isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {editingAppointment ? "Guardando cambios..." : "Reservando..."}
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      {editingAppointment
                        ? "Guardar y reenviar a confirmación"
                        : "Reservar este horario"}
                    </>
                  )}
                </button>
              </div>
            </aside>
          </div>
        ) : (
          /* Personal Appointment History */
          <section className="mt-6 space-y-3 sm:mt-8 sm:space-y-4">
            {renderPaymentKeyCard(false)}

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
                    (appt.status === "pending" ||
                      appt.status === "confirmed") &&
                    appt.appointment_date >= todayISO;
                  const itemizedServices: AppointmentAddon[] =
                    Array.isArray(appt.selected_services) &&
                    appt.selected_services.length > 0
                      ? appt.selected_services
                      : [];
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

                        {itemizedServices.length > 1 && (
                          <ul className="space-y-0.5 text-xs text-muted-fg">
                            {itemizedServices.map((s) => (
                              <li key={s.id}>
                                • {s.name}
                                {s.quantity > 1 ? ` × ${s.quantity}` : ""} (
                                {formatDuration(s.unit_duration * s.quantity)} ·{" "}
                                {formatCurrency(
                                  Number(s.unit_price) * s.quantity,
                                  settings.currency_code,
                                  settings.currency_locale
                                )}
                                )
                              </li>
                            ))}
                          </ul>
                        )}

                        {Array.isArray(appt.addons) &&
                          appt.addons.length > 0 && (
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
                            <>
                              <button
                                type="button"
                                onClick={() => handleStartModifyAppointment(appt)}
                                className="inline-flex items-center gap-1 rounded-xl border border-accent/40 bg-accent/10 px-3 py-1.5 text-[11px] font-semibold text-accent hover:bg-accent hover:text-accent-fg transition cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                                Modificar
                              </button>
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
                            </>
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
                  ? `${selectedDate} · ${selectedSlotObj.startLabel} (${formatDuration(
                      totalDuration
                    )})`
                  : allSelectedItems.length > 0
                  ? `${allSelectedItems.reduce(
                      (s, i) => s + i.quantity,
                      0
                    )} ítem(s) · ${formatDuration(totalDuration)}`
                  : "Elige tus servicios"}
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
              disabled={selectedMainList.length === 0 || isPending}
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
              {selectedStartTime
                ? editingAppointment
                  ? "Guardar cambios"
                  : "Confirmar cita"
                : "Elegir horario"}
            </button>
          </div>
        </div>
      )}

      {/* Birthday Invitation Popup (shown on each session until birthday is saved) */}
      <BirthdayModal
        open={birthdayModalOpen}
        onClose={() => setBirthdayModalOpen(false)}
        brandName={settings.brand_name}
        onSaved={(savedDate, birthdayPromo) => {
          setClientBirthDate(savedDate);
          if (birthdayPromo) {
            setPromoCodeInput(birthdayPromo.code);
            handleApplyPromoCode(birthdayPromo.code);
          }
        }}
      />

      {/* Client Edit Own Profile Modal */}
      {profileModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
          onClick={() => setProfileModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-accent/35 bg-surface p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                  Mi cuenta
                </p>
                <h3 className="font-display text-2xl font-semibold text-fg">
                  Editar mi perfil
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setProfileModalOpen(false)}
                className="rounded-full p-2 text-muted-fg hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {profileError && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                {profileError}
              </div>
            )}

            <form onSubmit={handleSaveOwnProfile} className="space-y-3">
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-muted-fg">Nombre completo</span>
                <input
                  type="text"
                  required
                  value={profileFormName}
                  onChange={(e) => setProfileFormName(e.target.value)}
                  className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-muted-fg">
                  Correo electrónico (solo lectura)
                </span>
                <input
                  type="email"
                  readOnly
                  value={profile.email}
                  className="w-full rounded-xl border border-border bg-surface-muted/70 px-3 py-2 text-sm text-muted-fg cursor-not-allowed"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-muted-fg">Teléfono / WhatsApp</span>
                <input
                  type="tel"
                  value={profileFormPhone}
                  onChange={(e) => setProfileFormPhone(e.target.value)}
                  placeholder="Ej. 300 123 4567"
                  className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-muted-fg">
                  Fecha de cumpleaños
                </span>
                {clientBirthDate ? (
                  <div className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-xs text-muted-fg">
                    <span className="font-semibold text-fg">{clientBirthDate}</span>
                    <p className="mt-0.5 text-[11px]">
                      Si necesitas corregir tu fecha de cumpleaños, solicítalo al estudio.
                    </p>
                  </div>
                ) : (
                  <input
                    type="date"
                    value={profileFormBirth}
                    onChange={(e) => setProfileFormBirth(e.target.value)}
                    className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                )}
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(false)}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {savingProfile ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  Guardar cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
