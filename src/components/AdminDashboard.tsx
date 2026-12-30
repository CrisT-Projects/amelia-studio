"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Bell,
  Calendar,
  CalendarDays,
  CalendarOff,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  Gift,
  KeyRound,
  List,
  Loader2,
  LogOut,
  Menu,
  Package,
  Palette,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Scissors,
  Send,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  WEEKDAYS_ES,
  formatDateSpanish,
  formatTime12h,
  formatWorkingDaysSummary,
  getLocalTodayISO,
} from "@/lib/availability";
import {
  CURRENCY_OPTIONS,
  SEASONAL_THEMES,
  THEME_PRESETS,
  formatCurrency,
  formatDuration,
  resolveThemeVariables,
} from "@/lib/themes";
import { sortServicesList } from "@/lib/service-sort";
import { BrandMark } from "@/components/BrandMark";
import { StatusBadge } from "@/components/StatusBadge";
import { AddToCalendarButton } from "@/components/AddToCalendarButton";
import { AdminAnalyticsPanel } from "@/components/AdminAnalyticsPanel";
import { AdminBookingModal } from "@/components/AdminBookingModal";
import {
  AdminBrandingStudio,
  type BrandingDraft,
} from "@/components/AdminBrandingStudio";
import { AdminModularThemeStudio } from "@/components/AdminModularThemeStudio";
import { AdminClientsPanel } from "@/components/AdminClientsPanel";
import { AdminEmailSettingsCard } from "@/components/AdminEmailSettingsCard";
import { AdminInventoryPanel } from "@/components/AdminInventoryPanel";
import { AdminLoyaltyPanel } from "@/components/AdminLoyaltyPanel";
import { AdminPromotionsPanel } from "@/components/AdminPromotionsPanel";
import {
  CollapsibleSection,
  ExpandCollapseAllButton,
} from "@/components/CollapsibleSection";
import { InlineAppointmentEditor } from "@/components/InlineAppointmentEditor";
import { ShareStudioModal } from "@/components/ShareStudioModal";
import { ServiceSortControl } from "@/components/ServiceSortControl";
import { PushNotificationToggle } from "@/components/PushNotificationToggle";
import {
  AdminAgendaCalendar,
  getRangeForCalendar,
  type CalendarGranularity,
} from "@/components/AdminAgendaCalendar";
import {
  addBlockedDateRangeAction,
  addBlockedTimeRangeAction,
  deleteCancelledAppointmentAction,
  deleteServiceAction,
  getAppointmentsByDateAction,
  getAppointmentsByStatusAction,
  getAppointmentsInRangeAction,
  getClientsDirectoryAction,
  getGlobalAgendaStatsAction,
  getInventoryDataAction,
  getPromotionsAndAnnouncementsAction,
  getVisitAnalyticsAction,
  notifyClientsAboutBlockAction,
  removeBlockedDateAction,
  reorderServicesAction,
  runRemindersNowAction,
  updateAppointmentStatusAction,
  updateBlockedDateAction,
  updatePaymentKeyAction,
  updateScheduleSettingsAction,
  updateServiceSortModeAction,
  updateSiteSettingsAction,
  upsertServiceAction,
} from "@/app/admin/actions";
import type {
  Announcement,
  Appointment,
  AppointmentStatus,
  BlockedDate,
  ClientDirectoryEntry,
  GlobalAgendaStats,
  InventoryItem,
  InventoryMovement,
  Profile,
  Promotion,
  Service,
  ServiceCategory,
  ServiceSortMode,
  SiteSettings,
  VisitAnalyticsSummary,
} from "@/lib/types";

type AdminTab =
  | "agenda"
  | "clients"
  | "services"
  | "inventory"
  | "schedule"
  | "promotions"
  | "analytics"
  | "branding";

const ADMIN_TABS: { id: AdminTab; label: string; icon: typeof Calendar }[] = [
  { id: "agenda", label: "Agenda", icon: Calendar },
  { id: "clients", label: "Clientes", icon: Users },
  { id: "services", label: "Servicios", icon: Scissors },
  { id: "inventory", label: "Insumos", icon: Package },
  { id: "schedule", label: "Horarios y Bloqueos", icon: CalendarOff },
  { id: "promotions", label: "Bonos y Avisos", icon: Gift },
  { id: "analytics", label: "Estadísticas", icon: BarChart3 },
  { id: "branding", label: "Marca y Tema", icon: Palette },
];

const REMINDER_PRESET_HOURS = [
  { value: 1, label: "1 h" },
  { value: 2, label: "2 h" },
  { value: 6, label: "6 h" },
  { value: 12, label: "12 h" },
  { value: 24, label: "24 h" },
  { value: 48, label: "48 h" },
];

const MIN_NOTICE_PRESETS = [
  { value: 0, label: "Sin mínimo" },
  { value: 1, label: "1 h" },
  { value: 2, label: "2 h" },
  { value: 4, label: "4 h" },
  { value: 12, label: "12 h" },
  { value: 24, label: "24 h" },
];

const MAX_ADVANCE_PRESETS = [
  { value: 7, label: "7 días" },
  { value: 15, label: "15 días" },
  { value: 30, label: "30 días" },
  { value: 60, label: "60 días" },
  { value: 90, label: "90 días" },
];

interface AdminDashboardProps {
  profile: Profile;
  initialSettings: SiteSettings;
  initialDate: string;
  initialAppointments: Appointment[];
  initialServices: Service[];
  initialBlockedDates: BlockedDate[];
  initialGlobalStats: GlobalAgendaStats;
  isDevEnvironment?: boolean;
}

export function AdminDashboard({
  profile,
  initialSettings,
  initialDate,
  initialAppointments,
  initialServices,
  initialBlockedDates,
  initialGlobalStats,
  isDevEnvironment = false,
}: AdminDashboardProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AdminTab>("agenda");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileAccountOpen, setMobileAccountOpen] = useState(false);
  const mobileNavRef = useRef<HTMLDivElement>(null);
  const mobileAccountRef = useRef<HTMLDivElement>(null);

  const [settings, setSettings] = useState<SiteSettings>(initialSettings);

  // ==================== AGENDA STATE ====================
  const [agendaDisplay, setAgendaDisplay] = useState<"list" | "calendar">("list");
  const [calendarGranularity, setCalendarGranularity] =
    useState<CalendarGranularity>("week");
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [listMode, setListMode] = useState<
    | "day"
    | "upcoming"
    | "status_all"
    | "status_pending"
    | "status_confirmed"
    | "status_completed"
  >("day");
  const [globalStats, setGlobalStats] =
    useState<GlobalAgendaStats>(initialGlobalStats);
  const [appointments, setAppointments] = useState<Appointment[]>(initialAppointments);
  const [calendarAppointments, setCalendarAppointments] = useState<Appointment[]>(
    initialAppointments
  );
  const [selectedCalAppt, setSelectedCalAppt] = useState<Appointment | null>(null);
  const [loadingAgenda, setLoadingAgenda] = useState<boolean>(false);
  const [updatingApptId, setUpdatingApptId] = useState<string | null>(null);

  // Admin Book / Reschedule / Edit Modal & Share QR Modal state
  const [bookingModalOpen, setBookingModalOpen] = useState<boolean>(false);
  const [rescheduleTarget, setRescheduleTarget] = useState<Appointment | null>(null);
  const [editingApptTarget, setEditingApptTarget] = useState<Appointment | null>(null);
  const [prefilledClientTarget, setPrefilledClientTarget] =
    useState<ClientDirectoryEntry | null>(null);
  const [shareModalOpen, setShareModalOpen] = useState<boolean>(false);

  // ==================== ANALYTICS & PROMOTIONS STATE ====================
  const [analytics, setAnalytics] = useState<VisitAnalyticsSummary | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState<boolean>(false);

  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [promoClientStats, setPromoClientStats] = useState({
    totalClients: 0,
    birthdayMonthClients: 0,
  });
  const [promosLoaded, setPromosLoaded] = useState<boolean>(false);
  const [loadingPromos, setLoadingPromos] = useState<boolean>(false);

  // Collapsible accordion state for Horarios y Bloqueos
  const [openScheduleSection, setOpenScheduleSection] = useState<
    "hours" | "notice" | "reminders" | "blocks" | null
  >(null);

  // ==================== SERVICES INLINE CRUD STATE ====================
  const [services, setServices] = useState<Service[]>(initialServices);
  const [serviceSort, setServiceSort] = useState<ServiceSortMode>(
    initialSettings.service_sort_mode ?? "price_desc"
  );
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [creatingCategory, setCreatingCategory] = useState<ServiceCategory | null>(
    null
  );
  const [svcName, setSvcName] = useState("");
  const [svcDescription, setSvcDescription] = useState("");
  const [svcCategory, setSvcCategory] = useState<ServiceCategory>("main");
  const [svcDuration, setSvcDuration] = useState("60");
  const [svcPrice, setSvcPrice] = useState("45000");
  const [svcAllowQty, setSvcAllowQty] = useState(false);
  const [svcActive, setSvcActive] = useState(true);

  // ==================== SCHEDULE, ADVANCE NOTICE, REMINDERS & BLOCKS STATE ====================
  const [workingDays, setWorkingDays] = useState<number[]>(
    Array.isArray(initialSettings.working_days) &&
      initialSettings.working_days.length > 0
      ? initialSettings.working_days
      : [1, 2, 3, 4, 5, 6]
  );
  const [workStart, setWorkStart] = useState(
    initialSettings.work_start_time.slice(0, 5)
  );
  const [workEnd, setWorkEnd] = useState(initialSettings.work_end_time.slice(0, 5));
  const [slotInterval, setSlotInterval] = useState(
    initialSettings.slot_interval_minutes
  );
  const [minNoticeHours, setMinNoticeHours] = useState<number>(
    initialSettings.min_booking_notice_hours ?? 2
  );
  const [maxAdvanceDays, setMaxAdvanceDays] = useState<number>(
    initialSettings.max_booking_advance_days ?? 30
  );
  const [reminderEnabled, setReminderEnabled] = useState<boolean>(
    initialSettings.reminder_enabled ?? true
  );
  const [reminderHours, setReminderHours] = useState<number>(
    initialSettings.reminder_hours_before ?? 24
  );
  const [runningReminders, setRunningReminders] = useState<boolean>(false);

  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>(initialBlockedDates);
  const [blockType, setBlockType] = useState<"full_day" | "time_range">("full_day");
  const [blockStart, setBlockStart] = useState<string>(getLocalTodayISO());
  const [blockEnd, setBlockEnd] = useState<string>(getLocalTodayISO());
  const [blockTimeStart, setBlockTimeStart] = useState<string>("12:00");
  const [blockTimeEnd, setBlockTimeEnd] = useState<string>("14:00");
  const [blockReason, setBlockReason] = useState<string>("Vacaciones");
  const [blockShowReason, setBlockShowReason] = useState<boolean>(false);
  const [blockNotifyClients, setBlockNotifyClients] = useState<boolean>(false);

  // Inline Edit Blocked Date State
  const [editingBlockId, setEditingBlockId] = useState<string | null>(null);
  const [editBlockType, setEditBlockType] = useState<"full_day" | "time_range">("full_day");
  const [editBlockDate, setEditBlockDate] = useState<string>(getLocalTodayISO());
  const [editBlockTimeStart, setEditBlockTimeStart] = useState<string>("12:00");
  const [editBlockTimeEnd, setEditBlockTimeEnd] = useState<string>("14:00");
  const [editBlockReason, setEditBlockReason] = useState<string>("");
  const [editBlockShowReason, setEditBlockShowReason] = useState<boolean>(false);
  const [editBlockNotifyClients, setEditBlockNotifyClients] = useState<boolean>(false);
  const [notifyingBlockId, setNotifyingBlockId] = useState<string | null>(null);

  // ==================== CLIENTS DIRECTORY STATE ====================
  const [clients, setClients] = useState<ClientDirectoryEntry[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [clientsLoaded, setClientsLoaded] = useState(false);

  // ==================== INVENTORY / SUPPLIES STATE ====================
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryMovements, setInventoryMovements] = useState<
    InventoryMovement[]
  >([]);
  const [inventoryLoaded, setInventoryLoaded] = useState(false);
  const [loadingInventory, setLoadingInventory] = useState(false);

  // ==================== BRANDING & THEME STUDIO STATE ====================
  const [brandingDraft, setBrandingDraft] = useState<BrandingDraft>(() => ({
    brandName: initialSettings.brand_name,
    brandTagline: initialSettings.brand_tagline,
    logoUrl: initialSettings.logo_url,
    themePreset: initialSettings.theme_preset,
    customBg: initialSettings.custom_background ?? "",
    customSurface: initialSettings.custom_surface ?? "",
    customPrimary: initialSettings.custom_primary ?? "",
    customAccent: initialSettings.custom_accent ?? "",
    customForeground: initialSettings.custom_foreground ?? "",
    fontPairing: initialSettings.font_pairing ?? "editorial",
    borderRadius: initialSettings.border_radius ?? "soft",
    savedCustomThemes: Array.isArray(initialSettings.saved_custom_themes)
      ? initialSettings.saved_custom_themes
      : [],
    seasonalTheme: initialSettings.seasonal_theme ?? "none",
    seasonalBannerText: initialSettings.seasonal_banner_text ?? "",
    seasonalIntensity: initialSettings.seasonal_intensity ?? "subtle",
    seasonalStartDate: initialSettings.seasonal_start_date ?? "",
    seasonalEndDate: initialSettings.seasonal_end_date ?? "",
    seasonalBannerEnabled: initialSettings.seasonal_banner_enabled !== false,
    seasonalBannerBg: initialSettings.seasonal_banner_bg ?? "",
    seasonalBannerTextColor: initialSettings.seasonal_banner_text_color ?? "",
    currencyCode: initialSettings.currency_code,
    currencyLocale: initialSettings.currency_locale,
    notificationEmail: initialSettings.notification_email,
  }));
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [promosSubTab, setPromosSubTab] = useState<"promos" | "loyalty">(
    "promos"
  );
  const [paymentKeyLabel, setPaymentKeyLabel] = useState(
    initialSettings.payment_key_label || "Llave de pago (Bre-B / Nequi)"
  );
  const [paymentKeyValue, setPaymentKeyValue] = useState(
    initialSettings.payment_key || ""
  );
  const [paymentInstructions, setPaymentInstructions] = useState(
    initialSettings.payment_instructions || ""
  );
  const [savingPaymentKey, setSavingPaymentKey] = useState(false);
  const [brandingStudioMode, setBrandingStudioMode] = useState<
    "modular" | "classic"
  >(() =>
    initialSettings.theme_studio_config?.enabled || isDevEnvironment
      ? "modular"
      : "classic"
  );
  const [inlineEditingApptId, setInlineEditingApptId] = useState<string | null>(
    null
  );
  const [openPaymentKeyCard, setOpenPaymentKeyCard] = useState(false);
  const [openEmailSettingsCard, setOpenEmailSettingsCard] = useState(false);
  const [brandingExpandAll, setBrandingExpandAll] = useState<{
    version: number;
    open: boolean;
  }>({ version: 0, open: false });

  function handleToggleAllBrandingSections() {
    const nextOpen = !brandingExpandAll.open;
    setOpenPaymentKeyCard(nextOpen);
    setOpenEmailSettingsCard(nextOpen);
    setBrandingExpandAll((prev) => ({
      version: prev.version + 1,
      open: nextOpen,
    }));
  }

  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [confirmSaveModal, setConfirmSaveModal] = useState<{
    title: string;
    description: string;
    confirmLabel?: string;
    onConfirm: () => void;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function notify(type: "success" | "error", message: string) {
    setToast({ type, message });
  }

  function requestSaveConfirmation(
    title: string,
    description: string,
    onConfirm: () => void,
    confirmLabel = "Sí, guardar cambios"
  ) {
    setConfirmSaveModal({ title, description, onConfirm, confirmLabel });
  }

  // ==================== DIRTY-STATE CHECKS ====================
  const isServiceSortDirty =
    serviceSort !== (settings.service_sort_mode ?? "price_desc");

  const isHoursDirty = useMemo(() => {
    const savedDays = [...(settings.working_days ?? [1, 2, 3, 4, 5, 6])]
      .sort((a, b) => a - b)
      .join(",");
    const currDays = [...workingDays].sort((a, b) => a - b).join(",");
    return (
      currDays !== savedDays ||
      workStart !== (settings.work_start_time?.slice(0, 5) ?? "09:00") ||
      workEnd !== (settings.work_end_time?.slice(0, 5) ?? "19:00") ||
      slotInterval !== (settings.slot_interval_minutes ?? 30)
    );
  }, [workingDays, workStart, workEnd, slotInterval, settings]);

  const isNoticeDirty =
    minNoticeHours !== (settings.min_booking_notice_hours ?? 2) ||
    maxAdvanceDays !== (settings.max_booking_advance_days ?? 60);

  const isRemindersDirty =
    reminderEnabled !== Boolean(settings.reminder_enabled) ||
    reminderHours !== (settings.reminder_hours_before ?? 24);

  const isScheduleDirty = isHoursDirty || isNoticeDirty || isRemindersDirty;

  const isBrandingDirty = useMemo(() => {
    const savedCustom = JSON.stringify(settings.saved_custom_themes ?? []);
    const currCustom = JSON.stringify(brandingDraft.savedCustomThemes);
    return (
      brandingDraft.brandName !== settings.brand_name ||
      brandingDraft.brandTagline !== settings.brand_tagline ||
      brandingDraft.logoUrl !== settings.logo_url ||
      brandingDraft.themePreset !== settings.theme_preset ||
      (brandingDraft.customPrimary || null) !== (settings.custom_primary || null) ||
      (brandingDraft.customAccent || null) !== (settings.custom_accent || null) ||
      (brandingDraft.customBg || null) !== (settings.custom_background || null) ||
      (brandingDraft.customSurface || null) !== (settings.custom_surface || null) ||
      (brandingDraft.customForeground || null) !==
        (settings.custom_foreground || null) ||
      brandingDraft.fontPairing !== (settings.font_pairing ?? "editorial") ||
      brandingDraft.borderRadius !== (settings.border_radius ?? "soft") ||
      brandingDraft.currencyCode !== settings.currency_code ||
      brandingDraft.currencyLocale !== settings.currency_locale ||
      brandingDraft.notificationEmail !== settings.notification_email ||
      brandingDraft.seasonalTheme !== (settings.seasonal_theme ?? "none") ||
      brandingDraft.seasonalBannerText !==
        (settings.seasonal_banner_text ?? "") ||
      brandingDraft.seasonalIntensity !==
        (settings.seasonal_intensity ?? "subtle") ||
      (brandingDraft.seasonalStartDate || null) !==
        (settings.seasonal_start_date || null) ||
      (brandingDraft.seasonalEndDate || null) !==
        (settings.seasonal_end_date || null) ||
      brandingDraft.seasonalBannerEnabled !==
        (settings.seasonal_banner_enabled !== false) ||
      (brandingDraft.seasonalBannerBg || null) !==
        (settings.seasonal_banner_bg || null) ||
      (brandingDraft.seasonalBannerTextColor || null) !==
        (settings.seasonal_banner_text_color || null) ||
      currCustom !== savedCustom
    );
  }, [brandingDraft, settings]);

  const isBlockEditDirty = useMemo(() => {
    if (!editingBlockId) return false;
    const orig = blockedDates.find((b) => b.id === editingBlockId);
    if (!orig) return false;
    const origType = orig.start_time && orig.end_time ? "time_range" : "full_day";
    return (
      editBlockDate !== orig.blocked_date ||
      editBlockType !== origType ||
      (editBlockType === "time_range" &&
        (editBlockTimeStart !== (orig.start_time?.slice(0, 5) ?? "") ||
          editBlockTimeEnd !== (orig.end_time?.slice(0, 5) ?? ""))) ||
      editBlockReason !== orig.reason ||
      editBlockShowReason !== Boolean(orig.show_reason_to_client) ||
      editBlockNotifyClients
    );
  }, [
    editingBlockId,
    blockedDates,
    editBlockDate,
    editBlockType,
    editBlockTimeStart,
    editBlockTimeEnd,
    editBlockReason,
    editBlockShowReason,
    editBlockNotifyClients,
  ]);

  function isServiceEditorDirty(existingService?: Service): boolean {
    if (!existingService) {
      return (
        svcName.trim().length > 0 &&
        svcDuration.trim().length > 0 &&
        svcPrice.trim().length > 0
      );
    }
    return (
      svcName !== existingService.name ||
      svcDescription !== existingService.description ||
      svcCategory !== existingService.category ||
      svcDuration !== String(existingService.duration_minutes) ||
      svcPrice !== String(Number(existingService.price)) ||
      svcAllowQty !== existingService.allow_quantity ||
      svcActive !== existingService.is_active
    );
  }

  // Close mobile dropdowns on outside click
  useEffect(() => {
    if (!mobileNavOpen && !mobileAccountOpen) return;
    function onOutside(e: MouseEvent) {
      if (
        mobileNavRef.current &&
        !mobileNavRef.current.contains(e.target as Node)
      ) {
        setMobileNavOpen(false);
      }
      if (
        mobileAccountRef.current &&
        !mobileAccountRef.current.contains(e.target as Node)
      ) {
        setMobileAccountOpen(false);
      }
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, [mobileNavOpen, mobileAccountOpen]);

  async function loadAnalytics() {
    setLoadingAnalytics(true);
    const res = await getVisitAnalyticsAction();
    if (res.ok) {
      setAnalytics(res.summary);
    } else {
      notify("error", res.error);
    }
    setLoadingAnalytics(false);
  }

  async function loadPromotions() {
    setLoadingPromos(true);
    const res = await getPromotionsAndAnnouncementsAction();
    if (res.ok) {
      setPromotions(res.promotions);
      setAnnouncements(res.announcements);
      setPromoClientStats(res.clientStats);
      setPromosLoaded(true);
    } else {
      notify("error", res.error);
    }
    setLoadingPromos(false);
  }

  async function loadClients() {
    setLoadingClients(true);
    const res = await getClientsDirectoryAction();
    if (res.ok) {
      setClients(res.clients);
      setClientsLoaded(true);
    } else {
      notify("error", res.error);
    }
    setLoadingClients(false);
  }

  async function loadInventory() {
    setLoadingInventory(true);
    const res = await getInventoryDataAction();
    if (res.ok) {
      setInventoryItems(res.items);
      setInventoryMovements(res.movements);
      setInventoryLoaded(true);
    } else {
      notify("error", res.error);
    }
    setLoadingInventory(false);
  }

  function handleSelectTab(tab: AdminTab) {
    setActiveTab(tab);
    setMobileNavOpen(false);
    if (tab === "clients" && !clientsLoaded && !loadingClients) {
      loadClients();
    }
    if (tab === "inventory" && !inventoryLoaded && !loadingInventory) {
      loadInventory();
    }
    if (tab === "analytics" && !analytics && !loadingAnalytics) {
      loadAnalytics();
    }
    if (tab === "promotions" && !promosLoaded && !loadingPromos) {
      loadPromotions();
    }
  }

  function applyLiveThemeFromSettings(partial: Partial<SiteSettings>) {
    const vars = resolveThemeVariables(partial);
    const root = document.documentElement;
    Object.entries(vars).forEach(([key, value]) => {
      root.style.setProperty(key, value);
    });
    root.dataset.uiRadius = partial.border_radius ?? "soft";
  }

  function applyLiveThemeFromDraft(nextDraft: BrandingDraft) {
    applyLiveThemeFromSettings({
      theme_preset: nextDraft.themePreset,
      custom_background: nextDraft.customBg || null,
      custom_surface: nextDraft.customSurface || null,
      custom_primary: nextDraft.customPrimary || null,
      custom_accent: nextDraft.customAccent || null,
      custom_foreground: nextDraft.customForeground || null,
      font_pairing: nextDraft.fontPairing,
      border_radius: nextDraft.borderRadius,
    });
  }

  // ==================== AGENDA HANDLERS ====================
  async function refreshGlobalStats() {
    const res = await getGlobalAgendaStatsAction();
    if (res.ok) {
      setGlobalStats(res.stats);
    }
  }

  async function loadStatusFilteredList(
    filter: "all" | "pending" | "confirmed" | "completed"
  ) {
    setAgendaDisplay("list");
    setSelectedCalAppt(null);
    setLoadingAgenda(true);
    setListMode(
      filter === "all"
        ? "status_all"
        : filter === "pending"
        ? "status_pending"
        : filter === "confirmed"
        ? "status_confirmed"
        : "status_completed"
    );

    const res = await getAppointmentsByStatusAction(filter);
    if (res.ok) {
      setAppointments(res.appointments);
    } else {
      notify("error", res.error);
    }
    setLoadingAgenda(false);
  }

  async function loadListAgenda(
    dateOrMode: string,
    mode: "day" | "upcoming" = "day"
  ) {
    setLoadingAgenda(true);
    setListMode(mode);
    if (mode === "day") setSelectedDate(dateOrMode);

    const res = await getAppointmentsByDateAction(
      mode === "upcoming" ? "ALL_UPCOMING" : dateOrMode
    );
    if (res.ok) {
      setAppointments(res.appointments);
    } else {
      notify("error", res.error);
    }
    setLoadingAgenda(false);
  }

  async function loadCalendarAgenda(
    granularity: CalendarGranularity,
    anchor: string
  ) {
    setLoadingAgenda(true);
    setCalendarGranularity(granularity);
    setSelectedDate(anchor);
    setSelectedCalAppt(null);

    const { startDate, endDate } = getRangeForCalendar(granularity, anchor);
    const res = await getAppointmentsInRangeAction(startDate, endDate);
    if (res.ok) {
      setCalendarAppointments(res.appointments);
    } else {
      notify("error", res.error);
    }
    setLoadingAgenda(false);
  }

  function switchAgendaDisplay(next: "list" | "calendar") {
    setAgendaDisplay(next);
    if (next === "calendar") {
      loadCalendarAgenda(calendarGranularity, selectedDate);
    } else if (
      listMode === "status_all" ||
      listMode === "status_pending" ||
      listMode === "status_confirmed" ||
      listMode === "status_completed"
    ) {
      const f =
        listMode === "status_all"
          ? "all"
          : listMode === "status_pending"
          ? "pending"
          : listMode === "status_confirmed"
          ? "confirmed"
          : "completed";
      loadStatusFilteredList(f);
    } else {
      loadListAgenda(selectedDate, listMode);
    }
  }

  function shiftDate(days: number) {
    const [y, m, d] = selectedDate.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + days);
    const nextIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(dt.getDate()).padStart(2, "0")}`;
    loadListAgenda(nextIso, "day");
  }

  async function handleStatusChange(
    appointmentId: string,
    status: AppointmentStatus
  ) {
    setUpdatingApptId(appointmentId);
    const res = await updateAppointmentStatusAction(appointmentId, status);
    if (res.ok) {
      setAppointments((prev) =>
        prev.map((a) => (a.id === appointmentId ? res.appointment : a))
      );
      setCalendarAppointments((prev) =>
        prev.map((a) => (a.id === appointmentId ? res.appointment : a))
      );
      setSelectedCalAppt((prev) =>
        prev && prev.id === appointmentId ? res.appointment : prev
      );
      await refreshGlobalStats();
      notify("success", "Estado de la cita actualizado correctamente.");
    } else {
      notify("error", res.error);
    }
    setUpdatingApptId(null);
  }

  async function handleDeleteCancelledAppointment(appointmentId: string) {
    if (
      !window.confirm(
        "¿Seguro que deseas eliminar permanentemente esta cita cancelada?"
      )
    ) {
      return;
    }

    setUpdatingApptId(appointmentId);
    const res = await deleteCancelledAppointmentAction(appointmentId);
    if (!res.ok) {
      notify("error", res.error);
    } else {
      setAppointments((prev) => prev.filter((a) => a.id !== appointmentId));
      setCalendarAppointments((prev) =>
        prev.filter((a) => a.id !== appointmentId)
      );
      if (selectedCalAppt?.id === appointmentId) {
        setSelectedCalAppt(null);
      }
      await refreshGlobalStats();
      notify("success", "Cita cancelada eliminada correctamente.");
    }
    setUpdatingApptId(null);
  }

  function openNewBookingModal() {
    setRescheduleTarget(null);
    setEditingApptTarget(null);
    setPrefilledClientTarget(null);
    setBookingModalOpen(true);
  }

  function openRescheduleModal(appt: Appointment) {
    setEditingApptTarget(null);
    setPrefilledClientTarget(null);
    setRescheduleTarget(appt);
    setBookingModalOpen(true);
  }

  function openEditAppointmentModal(appt: Appointment) {
    setRescheduleTarget(null);
    setPrefilledClientTarget(null);
    setEditingApptTarget(appt);
    setBookingModalOpen(true);
  }

  function openBookForClientModal(client: ClientDirectoryEntry) {
    setRescheduleTarget(null);
    setEditingApptTarget(null);
    setPrefilledClientTarget(client);
    setBookingModalOpen(true);
  }

  function handleAdminBookingSuccess(
    saved: Appointment,
    mode: "created" | "rescheduled" | "modified"
  ) {
    const actionWord =
      mode === "modified"
        ? "modificada"
        : mode === "rescheduled"
        ? "reagendada"
        : "agendada";

    notify(
      "success",
      `Cita ${actionWord} para ${saved.client_name} el ${saved.appointment_date} a las ${formatTime12h(
        saved.start_time
      )}.`
    );

    if (selectedCalAppt?.id === saved.id) {
      setSelectedCalAppt(saved);
    }

    refreshGlobalStats();

    if (clientsLoaded) {
      loadClients();
    }

    if (agendaDisplay === "calendar") {
      loadCalendarAgenda(calendarGranularity, saved.appointment_date);
    } else if (listMode === "upcoming") {
      loadListAgenda("ALL_UPCOMING", "upcoming");
    } else if (listMode.startsWith("status_")) {
      const statusKey = listMode.replace("status_", "") as
        | "all"
        | "pending"
        | "confirmed"
        | "completed";
      loadStatusFilteredList(statusKey);
    } else {
      loadListAgenda(saved.appointment_date, "day");
    }
  }

  // ==================== INLINE SERVICES CRUD HANDLERS ====================
  function openCreateService(category: ServiceCategory) {
    setEditingServiceId(null);
    setCreatingCategory(category);
    setSvcName("");
    setSvcDescription("");
    setSvcCategory(category);
    setSvcDuration(category === "main" ? "60" : "15");
    setSvcPrice(category === "main" ? "45000" : "10000");
    setSvcAllowQty(category === "addon");
    setSvcActive(true);
  }

  function openInlineEditService(service: Service) {
    setCreatingCategory(null);
    setEditingServiceId(service.id);
    setSvcName(service.name);
    setSvcDescription(service.description);
    setSvcCategory(service.category);
    setSvcDuration(String(service.duration_minutes));
    setSvcPrice(String(Number(service.price)));
    setSvcAllowQty(service.allow_quantity);
    setSvcActive(service.is_active);
  }

  function cancelServiceEditor() {
    setEditingServiceId(null);
    setCreatingCategory(null);
  }

  function handleSaveService(e: React.FormEvent, existingService?: Service) {
    e.preventDefault();
    if (!isServiceEditorDirty(existingService)) return;

    const parsedDuration = Number(svcDuration);
    const parsedPrice = Number(svcPrice);

    if (
      !svcDuration.trim() ||
      !Number.isFinite(parsedDuration) ||
      parsedDuration < 5 ||
      parsedDuration > 480
    ) {
      notify("error", "La duración debe estar entre 5 y 480 minutos.");
      return;
    }

    if (
      !svcPrice.trim() ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice < 0
    ) {
      notify("error", "Ingresa un precio válido (mayor o igual a 0).");
      return;
    }

    requestSaveConfirmation(
      existingService ? "Guardar cambios del servicio" : "Crear nuevo servicio",
      existingService
        ? `¿Confirmas que deseas guardar los cambios en "${svcName.trim() || existingService.name}"?`
        : `¿Confirmas que deseas agregar "${svcName.trim()}" al catálogo?`,
      () => {
        startTransition(async () => {
          const res = await upsertServiceAction({
            id: existingService?.id,
            name: svcName,
            description: svcDescription,
            category: svcCategory,
            duration_minutes: Math.round(parsedDuration),
            price: parsedPrice,
            allow_quantity: svcAllowQty,
            is_active: svcActive,
            sort_order: existingService?.sort_order,
          });

          if (!res.ok) {
            notify("error", res.error);
            return;
          }

          if (existingService) {
            setServices((prev) =>
              prev.map((s) => (s.id === res.service.id ? res.service : s))
            );
            notify("success", `Servicio "${res.service.name}" actualizado.`);
          } else {
            setServices((prev) => [...prev, res.service]);
            notify("success", `Servicio "${res.service.name}" creado.`);
          }
          cancelServiceEditor();
        });
      }
    );
  }

  function handleDeleteService(service: Service) {
    if (
      !window.confirm(
        `¿Seguro que deseas eliminar "${service.name}" del catálogo?`
      )
    ) {
      return;
    }

    startTransition(async () => {
      const res = await deleteServiceAction(service.id);
      if (!res.ok) {
        notify("error", res.error);
        return;
      }
      setServices((prev) => prev.filter((s) => s.id !== service.id));
      if (editingServiceId === service.id) setEditingServiceId(null);
      notify("success", `Servicio "${service.name}" eliminado.`);
    });
  }

  function handleChangeServiceSort(nextMode: ServiceSortMode) {
    setServiceSort(nextMode);
  }

  function handleSaveServiceSort() {
    if (!isServiceSortDirty) return;
    const label =
      serviceSort === "price_desc"
        ? "Mayor a menor precio"
        : serviceSort === "price_asc"
        ? "Menor a mayor precio"
        : "Relevancia manual";

    requestSaveConfirmation(
      "Guardar orden de servicios",
      `¿Confirmas que deseas cambiar el orden público de los servicios a "${label}"?`,
      () => {
        startTransition(async () => {
          const res = await updateServiceSortModeAction(serviceSort);
          if (!res.ok) {
            notify("error", res.error);
            return;
          }
          setSettings(res.settings);
          notify(
            "success",
            `Orden público de servicios guardado: ${label}.`
          );
          router.refresh();
        });
      }
    );
  }

  function handleMoveService(
    category: ServiceCategory,
    index: number,
    direction: -1 | 1
  ) {
    const list = sortServicesList(
      services.filter((s) => s.category === category),
      "relevance"
    );
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= list.length) return;

    const reordered = [...list];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);

    const orderMap = new Map(reordered.map((s, idx) => [s.id, idx + 1]));
    setServices((prev) =>
      prev.map((s) =>
        orderMap.has(s.id) ? { ...s, sort_order: orderMap.get(s.id)! } : s
      )
    );

    startTransition(async () => {
      const res = await reorderServicesAction(reordered.map((s) => s.id));
      if (!res.ok) {
        notify("error", res.error);
      }
    });
  }

  // ==================== SCHEDULE, NOTICE, REMINDERS & BLOCKS HANDLERS ====================
  function toggleWorkingDay(day: number) {
    setWorkingDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  }

  function handleSaveScheduleAndReminders(e: React.FormEvent) {
    e.preventDefault();
    if (!isScheduleDirty) return;

    requestSaveConfirmation(
      "Guardar configuración de agenda",
      "¿Confirmas que deseas guardar los cambios realizados en horarios, antelación y recordatorios?",
      () => {
        startTransition(async () => {
          const res = await updateScheduleSettingsAction({
            working_days: workingDays,
            work_start_time: workStart,
            work_end_time: workEnd,
            slot_interval_minutes: slotInterval,
            reminder_enabled: reminderEnabled,
            reminder_hours_before: reminderHours,
            min_booking_notice_hours: minNoticeHours,
            max_booking_advance_days: maxAdvanceDays,
          });

          if (!res.ok) {
            notify("error", res.error);
            return;
          }

          setSettings(res.settings);
          notify(
            "success",
            "Horarios, antelación para clientas y recordatorios guardados."
          );
          router.refresh();
        });
      }
    );
  }

  async function handleRunRemindersNow() {
    setRunningReminders(true);
    const res = await runRemindersNowAction();
    if (!res.ok) {
      notify("error", res.error);
    } else if (res.result.skippedReason === "reminders_disabled") {
      notify(
        "error",
        "Los recordatorios están desactivados. Actívalos y guarda primero."
      );
    } else if (res.result.checked === 0) {
      notify(
        "success",
        `Revisión completada: no hay citas pendientes dentro de las próximas ${settings.reminder_hours_before} hora(s).`
      );
    } else {
      notify(
        "success",
        `Recordatorios procesados: ${res.result.sent} enviado(s), ${res.result.failed} con error.`
      );
    }
    setRunningReminders(false);
  }

  function formatBroadcastSummary(stats?: {
    total: number;
    sent: number;
    failed: number;
  }) {
    if (!stats) return "";
    if (stats.total === 0) return " (no hay clientas registradas para notificar)";
    return ` · Notificación enviada a ${stats.sent}/${stats.total} clienta(s)`;
  }

  function handleAddBlock(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      if (blockType === "full_day") {
        const res = await addBlockedDateRangeAction(
          blockStart,
          blockEnd || blockStart,
          blockReason,
          blockShowReason,
          blockNotifyClients
        );
        if (!res.ok) {
          notify("error", res.error);
          return;
        }
        setBlockedDates((prev) => {
          const map = new Map(prev.map((b) => [b.id, b]));
          res.added.forEach((b) => map.set(b.id, b));
          return Array.from(map.values()).sort((a, b) =>
            a.blocked_date.localeCompare(b.blocked_date)
          );
        });
        setBlockNotifyClients(false);
        notify(
          "success",
          `Se bloquearon ${res.added.length} día(s) completo(s).${formatBroadcastSummary(
            res.notificationStats
          )}`
        );
      } else {
        const res = await addBlockedTimeRangeAction(
          blockStart,
          blockTimeStart,
          blockTimeEnd,
          blockReason,
          blockShowReason,
          blockNotifyClients
        );
        if (!res.ok) {
          notify("error", res.error);
          return;
        }
        setBlockedDates((prev) =>
          [...prev, res.added].sort((a, b) =>
            a.blocked_date.localeCompare(b.blocked_date)
          )
        );
        setBlockNotifyClients(false);
        notify(
          "success",
          `Horario ${formatTime12h(res.added.start_time!)} – ${formatTime12h(
            res.added.end_time!
          )} bloqueado para el ${res.added.blocked_date}.${formatBroadcastSummary(
            res.notificationStats
          )}`
        );
      }
    });
  }

  function openEditBlock(item: BlockedDate) {
    setEditingBlockId(item.id);
    setEditBlockDate(item.blocked_date);
    if (item.start_time && item.end_time) {
      setEditBlockType("time_range");
      setEditBlockTimeStart(item.start_time.slice(0, 5));
      setEditBlockTimeEnd(item.end_time.slice(0, 5));
    } else {
      setEditBlockType("full_day");
      setEditBlockTimeStart("12:00");
      setEditBlockTimeEnd("14:00");
    }
    setEditBlockReason(item.reason);
    setEditBlockShowReason(Boolean(item.show_reason_to_client));
    setEditBlockNotifyClients(false);
  }

  function cancelEditBlock() {
    setEditingBlockId(null);
  }

  function handleSaveEditBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBlockId || !isBlockEditDirty) return;

    requestSaveConfirmation(
      "Guardar cambios del bloqueo",
      editBlockNotifyClients
        ? "¿Confirmas que deseas guardar este bloqueo y notificar por correo a tus clientas?"
        : "¿Confirmas que deseas guardar los cambios realizados en este bloqueo?",
      () => {
        startTransition(async () => {
          const res = await updateBlockedDateAction({
            id: editingBlockId,
            blocked_date: editBlockDate,
            block_type: editBlockType,
            start_time: editBlockType === "time_range" ? editBlockTimeStart : null,
            end_time: editBlockType === "time_range" ? editBlockTimeEnd : null,
            reason: editBlockReason,
            show_reason_to_client: editBlockShowReason,
            notify_clients: editBlockNotifyClients,
          });

          if (!res.ok) {
            notify("error", res.error);
            return;
          }

          setBlockedDates((prev) =>
            prev
              .map((b) => (b.id === res.updated.id ? res.updated : b))
              .sort((a, b) => a.blocked_date.localeCompare(b.blocked_date))
          );
          setEditingBlockId(null);
          notify(
            "success",
            `Bloqueo actualizado correctamente.${formatBroadcastSummary(
              res.notificationStats
            )}`
          );
        });
      }
    );
  }

  async function handleNotifyClientsForBlock(item: BlockedDate) {
    const confirmed = window.confirm(
      `¿Enviar un correo a todas tus clientas registradas avisando sobre el bloqueo del ${formatDateSpanish(
        item.blocked_date
      )}?${
        item.show_reason_to_client
          ? ` (Incluirá el motivo: "${item.reason}")`
          : " (El motivo es privado y NO se incluirá en el correo)"
      }`
    );
    if (!confirmed) return;

    setNotifyingBlockId(item.id);
    const res = await notifyClientsAboutBlockAction(item.id);
    if (!res.ok) {
      notify("error", res.error);
    } else if (res.notificationStats.total === 0) {
      notify("error", "No hay clientas registradas con correo para notificar.");
    } else {
      notify(
        "success",
        `Aviso enviado a ${res.notificationStats.sent} de ${res.notificationStats.total} clienta(s) registrada(s).`
      );
    }
    setNotifyingBlockId(null);
  }

  function handleRemoveBlockedDate(id: string) {
    startTransition(async () => {
      const res = await removeBlockedDateAction(id);
      if (!res.ok) {
        notify("error", res.error);
        return;
      }
      setBlockedDates((prev) => prev.filter((b) => b.id !== id));
      if (editingBlockId === id) setEditingBlockId(null);
      notify("success", "Bloqueo eliminado. El espacio vuelve a estar libre.");
    });
  }

  // ==================== BRANDING HANDLERS ====================
  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      notify("error", "El archivo debe pesar menos de 5 MB.");
      return;
    }

    const allowedTypes = ["image/png", "image/jpeg", "image/webp"];
    if (!allowedTypes.includes(file.type)) {
      notify("error", "Formato no permitido. Usa PNG, JPG o WebP.");
      return;
    }

    setUploadingLogo(true);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "png";
      const filePath = `logo-${Date.now()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("brand-assets")
        .upload(filePath, file, { upsert: true });

      if (uploadError) {
        notify("error", `Error subiendo logo: ${uploadError.message}`);
        setUploadingLogo(false);
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("brand-assets").getPublicUrl(filePath);

      setBrandingDraft((prev) => ({ ...prev, logoUrl: publicUrl }));
      notify(
        "success",
        'Logo cargado. Puedes extraer su paleta o confirmar en "Guardar y publicar marca y tema".'
      );
    } catch {
      notify("error", "No se pudo subir la imagen.");
    } finally {
      setUploadingLogo(false);
    }
  }

  function handleSaveBranding(e: React.FormEvent) {
    e.preventDefault();
    if (!isBrandingDirty) return;

    requestSaveConfirmation(
      "Guardar y publicar marca y tema",
      "¿Confirmas que deseas guardar los cambios de identidad, 5 colores, tipografía, estilo de bordes, temas guardados y temporada en la vista de clientas?",
      () => {
        startTransition(async () => {
          const res = await updateSiteSettingsAction({
            brand_name: brandingDraft.brandName,
            brand_tagline: brandingDraft.brandTagline,
            logo_url: brandingDraft.logoUrl,
            theme_preset: brandingDraft.themePreset,
            custom_primary: brandingDraft.customPrimary || null,
            custom_accent: brandingDraft.customAccent || null,
            custom_background: brandingDraft.customBg || null,
            custom_surface: brandingDraft.customSurface || null,
            custom_foreground: brandingDraft.customForeground || null,
            font_pairing: brandingDraft.fontPairing,
            border_radius: brandingDraft.borderRadius,
            saved_custom_themes: brandingDraft.savedCustomThemes,
            seasonal_theme: brandingDraft.seasonalTheme,
            seasonal_banner_text: brandingDraft.seasonalBannerText,
            seasonal_intensity: brandingDraft.seasonalIntensity,
            seasonal_start_date: brandingDraft.seasonalStartDate || null,
            seasonal_end_date: brandingDraft.seasonalEndDate || null,
            seasonal_banner_enabled: brandingDraft.seasonalBannerEnabled,
            seasonal_banner_bg: brandingDraft.seasonalBannerBg || null,
            seasonal_banner_text_color:
              brandingDraft.seasonalBannerTextColor || null,
            currency_code: brandingDraft.currencyCode,
            currency_locale: brandingDraft.currencyLocale,
            notification_email: brandingDraft.notificationEmail,
            work_start_time: workStart,
            work_end_time: workEnd,
            slot_interval_minutes: slotInterval,
          });

          if (!res.ok) {
            notify("error", res.error);
            return;
          }

          setSettings(res.settings);
          setBrandingDraft({
            brandName: res.settings.brand_name,
            brandTagline: res.settings.brand_tagline,
            logoUrl: res.settings.logo_url,
            themePreset: res.settings.theme_preset,
            customBg: res.settings.custom_background ?? "",
            customSurface: res.settings.custom_surface ?? "",
            customPrimary: res.settings.custom_primary ?? "",
            customAccent: res.settings.custom_accent ?? "",
            customForeground: res.settings.custom_foreground ?? "",
            fontPairing: res.settings.font_pairing ?? "editorial",
            borderRadius: res.settings.border_radius ?? "soft",
            savedCustomThemes: res.settings.saved_custom_themes ?? [],
            seasonalTheme: res.settings.seasonal_theme ?? "none",
            seasonalBannerText: res.settings.seasonal_banner_text ?? "",
            seasonalIntensity: res.settings.seasonal_intensity ?? "subtle",
            seasonalStartDate: res.settings.seasonal_start_date ?? "",
            seasonalEndDate: res.settings.seasonal_end_date ?? "",
            seasonalBannerEnabled:
              res.settings.seasonal_banner_enabled !== false,
            seasonalBannerBg: res.settings.seasonal_banner_bg ?? "",
            seasonalBannerTextColor:
              res.settings.seasonal_banner_text_color ?? "",
            currencyCode: res.settings.currency_code,
            currencyLocale: res.settings.currency_locale,
            notificationEmail: res.settings.notification_email,
          });
          applyLiveThemeFromSettings(res.settings);
          notify(
            "success",
            "¡Identidad de marca, diseño visual y temporada guardados y publicados!"
          );
          router.refresh();
        });
      },
      "Sí, guardar y publicar"
    );
  }

  const mainServices = useMemo(
    () =>
      sortServicesList(
        services.filter((s) => s.category === "main"),
        serviceSort
      ),
    [services, serviceSort]
  );
  const addonServices = useMemo(
    () =>
      sortServicesList(
        services.filter((s) => s.category === "addon"),
        serviceSort
      ),
    [services, serviceSort]
  );
  const activeTabMeta =
    ADMIN_TABS.find((t) => t.id === activeTab) ?? ADMIN_TABS[0];
  const ActiveTabIcon = activeTabMeta.icon;

  function renderInlineServiceEditor(existingService?: Service, isModal = false) {
    return (
      <form
        onSubmit={(e) => handleSaveService(e, existingService)}
        className={
          isModal
            ? "space-y-4"
            : "rounded-2xl border-2 border-accent bg-surface p-4 shadow-md space-y-3"
        }
      >
        <div
          className={`flex items-center justify-between gap-2 ${
            isModal ? "border-b border-border/70 pb-3" : ""
          }`}
        >
          <div>
            {isModal && (
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                Catálogo de servicios
              </p>
            )}
            <p
              className={
                isModal
                  ? "font-display text-2xl font-semibold text-fg"
                  : "text-xs font-semibold uppercase tracking-wider text-accent"
              }
            >
              {existingService
                ? "Editando servicio"
                : svcCategory === "main"
                ? "Nuevo servicio principal"
                : "Nuevo adicional / diseño"}
            </p>
          </div>
          <button
            type="button"
            onClick={cancelServiceEditor}
            aria-label="Cerrar"
            className="rounded-full p-1.5 text-muted-fg hover:bg-surface-muted hover:text-fg cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-muted-fg">
              Nombre
            </label>
            <input
              type="text"
              required
              autoFocus
              value={svcName}
              onChange={(e) => setSvcName(e.target.value)}
              placeholder="Ej. Manicura Semipermanente"
              className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-fg">
              Duración (min)
            </label>
            <input
              type="text"
              inputMode="numeric"
              required
              placeholder="Ej. 60"
              value={svcDuration}
              onChange={(e) => {
                const digits = e.target.value.replace(/[^\d]/g, "");
                setSvcDuration(digits);
              }}
              className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-muted-fg">
              Precio ({settings.currency_code})
            </label>
            <input
              type="text"
              inputMode="decimal"
              required
              placeholder="Ej. 50000"
              value={svcPrice}
              onChange={(e) => {
                const cleaned = e.target.value
                  .replace(/,/g, ".")
                  .replace(/[^\d.]/g, "")
                  .replace(/(\..*)\./g, "$1");
                setSvcPrice(cleaned);
              }}
              className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-[11px] font-medium text-muted-fg">
              Descripción (opcional)
            </label>
            <input
              type="text"
              value={svcDescription}
              onChange={(e) => setSvcDescription(e.target.value)}
              placeholder="Detalle breve del servicio"
              className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 flex flex-wrap items-center gap-4 pt-1">
            <select
              value={svcCategory}
              onChange={(e) =>
                setSvcCategory(e.target.value as ServiceCategory)
              }
              className="rounded-lg border border-border bg-bg/50 px-2.5 py-1.5 text-xs text-fg focus:border-accent focus:outline-none"
            >
              <option value="main">Principal</option>
              <option value="addon">Adicional</option>
            </select>

            {svcCategory === "addon" && (
              <label className="inline-flex items-center gap-1.5 text-xs text-fg cursor-pointer">
                <input
                  type="checkbox"
                  checked={svcAllowQty}
                  onChange={(e) => setSvcAllowQty(e.target.checked)}
                  className="rounded border-border"
                />
                Por cantidad
              </label>
            )}

            <label className="inline-flex items-center gap-1.5 text-xs text-fg cursor-pointer">
              <input
                type="checkbox"
                checked={svcActive}
                onChange={(e) => setSvcActive(e.target.checked)}
                className="rounded border-border"
              />
              Visible
            </label>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={cancelServiceEditor}
            className="rounded-xl border border-border px-3.5 py-1.5 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
          >
            Cancelar
          </button>
          {isServiceEditorDirty(existingService) ? (
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {existingService ? "Guardar cambios" : "Guardar servicio"}
            </button>
          ) : (
            <span className="text-[11px] text-muted-fg px-2">
              {existingService ? "Sin cambios" : "Completa los campos"}
            </span>
          )}
        </div>
      </form>
    );
  }

  return (
    <div className="min-h-screen flex flex-col overflow-x-hidden">
      <div className="h-1.5 w-full bg-gradient-to-r from-primary via-accent to-accent/70" />
      {/* Minimalist Responsive Navbar */}
      <header className="sticky top-0 z-30 border-b border-accent/20 bg-bg/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6 sm:py-3.5">
          <BrandMark
            settings={{
              brand_name: brandingDraft.brandName || settings.brand_name,
              brand_tagline:
                brandingDraft.brandTagline || settings.brand_tagline,
              logo_url: brandingDraft.logoUrl || settings.logo_url,
            }}
            size="sm"
          />

          {/* Desktop Account Controls */}
          <div className="hidden sm:flex items-center gap-2.5">
            <PushNotificationToggle onFeedback={notify} />

            <button
              type="button"
              onClick={() => setShareModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-3.5 py-2 text-xs font-semibold text-accent hover:bg-accent hover:text-accent-fg transition cursor-pointer"
            >
              <QrCode className="h-3.5 w-3.5" />
              Compartir / QR
            </button>

            <Link
              href="/reservar"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-muted transition"
            >
              <ExternalLink className="h-3.5 w-3.5 text-accent" />
              Vista Clienta
            </Link>

            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-muted transition cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Salir
              </button>
            </form>
          </div>

          {/* Mobile Compact Actions */}
          <div ref={mobileAccountRef} className="relative flex items-center gap-1.5 sm:hidden">
            <PushNotificationToggle compact onFeedback={notify} />
            <button
              type="button"
              onClick={openNewBookingModal}
              className="inline-flex items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-xs font-semibold text-accent-fg shadow-xs cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Cita
            </button>
            <button
              type="button"
              onClick={() => setMobileAccountOpen((p) => !p)}
              aria-label="Menú"
              className="rounded-full border border-border bg-surface p-2 text-fg hover:bg-surface-muted cursor-pointer"
            >
              {mobileAccountOpen ? (
                <X className="h-4 w-4" />
              ) : (
                <Menu className="h-4 w-4" />
              )}
            </button>

            {mobileAccountOpen && (
              <div className="absolute right-0 top-11 z-40 w-56 overflow-hidden rounded-2xl border border-accent/25 bg-surface p-2 shadow-xl">
                <div className="border-b border-border/70 px-3 py-2">
                  <p className="text-xs font-semibold text-fg">Administración</p>
                  <p className="text-[11px] text-muted-fg truncate">
                    {profile.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMobileAccountOpen(false);
                    setShareModalOpen(true);
                  }}
                  className="mt-1 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-fg hover:bg-accent/10 hover:text-accent cursor-pointer"
                >
                  <QrCode className="h-3.5 w-3.5 text-accent" />
                  Compartir / Código QR
                </button>
                <Link
                  href="/reservar"
                  onClick={() => setMobileAccountOpen(false)}
                  className="mt-1 flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-fg hover:bg-accent/10 hover:text-accent"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-accent" />
                  Vista Clienta
                </Link>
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
        {/* Responsive Navigation */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="hidden md:block">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
              Panel Administrativo
            </p>
            <p className="mt-0.5 text-xs text-muted-fg">
              Sesión iniciada como {profile.email}
            </p>
          </div>

          {/* Mobile Section Dropdown Selector */}
          <div ref={mobileNavRef} className="relative md:hidden">
            <button
              type="button"
              onClick={() => setMobileNavOpen((p) => !p)}
              className="flex w-full items-center justify-between gap-2 rounded-2xl border border-accent/30 bg-surface px-4 py-3 text-sm font-semibold text-fg shadow-xs cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <ActiveTabIcon className="h-4 w-4 text-accent" />
                {activeTabMeta.label}
              </span>
              <ChevronDown
                className={`h-4 w-4 text-muted-fg transition ${
                  mobileNavOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {mobileNavOpen && (
              <div className="absolute inset-x-0 top-13 z-30 overflow-hidden rounded-2xl border border-accent/30 bg-surface p-1.5 shadow-xl">
                {ADMIN_TABS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => handleSelectTab(id)}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition cursor-pointer ${
                      activeTab === id
                        ? "bg-accent text-accent-fg"
                        : "text-fg hover:bg-surface-muted"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Desktop 5-Tab Bar */}
          <nav className="hidden md:flex flex-wrap gap-1.5 rounded-2xl border border-accent/25 bg-surface p-1.5 shadow-xs">
            {ADMIN_TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectTab(id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition cursor-pointer ${
                  activeTab === id
                    ? "bg-accent text-accent-fg shadow-xs"
                    : "text-muted-fg hover:text-fg hover:bg-accent/10"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </nav>
        </div>

        {/* Toast Notification */}
        {toast && (
          <div
            className={`mt-5 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs sm:text-sm ${
              toast.type === "success"
                ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                : "border-rose-300 bg-rose-50 text-rose-950"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {toast.type === "success" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-700 shrink-0" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* ==================== TAB 1: AGENDA (LIST + CALENDAR) ==================== */}
        {activeTab === "agenda" && (
          <section className="mt-6 space-y-5 sm:mt-8 sm:space-y-6">
            {/* Toolbar: Lista vs Calendario + Nueva Cita Admin */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="grid grid-cols-2 w-full sm:w-auto rounded-2xl border border-accent/25 bg-surface p-1 shadow-xs sm:inline-flex">
                <button
                  type="button"
                  onClick={() => switchAgendaDisplay("list")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium transition cursor-pointer ${
                    agendaDisplay === "list"
                      ? "bg-primary text-primary-fg shadow-xs"
                      : "text-muted-fg hover:text-fg"
                  }`}
                >
                  <List className="h-3.5 w-3.5" />
                  Lista
                </button>
                <button
                  type="button"
                  onClick={() => switchAgendaDisplay("calendar")}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium transition cursor-pointer ${
                    agendaDisplay === "calendar"
                      ? "bg-primary text-primary-fg shadow-xs"
                      : "text-muted-fg hover:text-fg"
                  }`}
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Calendario
                </button>
              </div>

              <button
                type="button"
                onClick={openNewBookingModal}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 transition cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Agendar cita
              </button>
            </div>

            {/* Global Interactive KPI Strip */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
              <button
                type="button"
                onClick={() => loadStatusFilteredList("all")}
                className={`rounded-2xl border p-3.5 sm:p-4 text-left transition cursor-pointer ${
                  agendaDisplay === "list" && listMode === "status_all"
                    ? "border-accent bg-accent/10 ring-2 ring-accent/25 shadow-xs"
                    : "border-border bg-surface hover:border-accent/50"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[11px] sm:text-xs font-medium text-muted-fg">
                    Total
                  </p>
                  <span className="text-[10px] text-muted-fg/80">Global</span>
                </div>
                <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-fg">
                  {globalStats.total}
                </p>
                <p className="mt-0.5 text-[10px] text-muted-fg">
                  Toca para ver lista
                </p>
              </button>

              <button
                type="button"
                onClick={() => loadStatusFilteredList("pending")}
                className={`rounded-2xl border p-3.5 sm:p-4 text-left transition cursor-pointer ${
                  agendaDisplay === "list" && listMode === "status_pending"
                    ? "border-amber-500 bg-amber-50/90 ring-2 ring-amber-400/40 shadow-xs"
                    : "border-border bg-surface hover:border-amber-400"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[11px] sm:text-xs font-medium text-amber-800">
                    Pendientes
                  </p>
                  <span className="text-[10px] text-amber-700/80">Global</span>
                </div>
                <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-amber-700">
                  {globalStats.pending}
                </p>
                <p className="mt-0.5 text-[10px] text-muted-fg">
                  Filtrar por confirmar
                </p>
              </button>

              <button
                type="button"
                onClick={() => loadStatusFilteredList("confirmed")}
                className={`rounded-2xl border p-3.5 sm:p-4 text-left transition cursor-pointer ${
                  agendaDisplay === "list" && listMode === "status_confirmed"
                    ? "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/35 shadow-xs"
                    : "border-border bg-surface hover:border-emerald-500"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[11px] sm:text-xs font-medium text-emerald-800">
                    Confirmadas
                  </p>
                  <span className="text-[10px] text-emerald-700/80">Global</span>
                </div>
                <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-emerald-700">
                  {globalStats.confirmed}
                </p>
                <p className="mt-0.5 text-[10px] text-muted-fg">
                  Filtrar confirmadas
                </p>
              </button>

              <button
                type="button"
                onClick={() => loadStatusFilteredList("completed")}
                className={`rounded-2xl border p-3.5 sm:p-4 text-left transition cursor-pointer ${
                  agendaDisplay === "list" && listMode === "status_completed"
                    ? "border-blue-700 bg-blue-50 ring-2 ring-blue-600/30 shadow-xs"
                    : "border-blue-500/40 bg-blue-50/40 hover:border-blue-600"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="text-[11px] sm:text-xs font-semibold text-blue-800">
                    Estimado
                  </p>
                  <span className="text-[10px] font-medium text-blue-700">
                    {globalStats.completed} comp.
                  </span>
                </div>
                <p className="mt-0.5 font-display text-xl sm:text-2xl font-semibold text-fg truncate">
                  {formatCurrency(
                    globalStats.completedRevenue,
                    settings.currency_code,
                    settings.currency_locale
                  )}
                </p>
                <p className="mt-0.5 text-[10px] text-blue-800/80">
                  Solo citas completadas
                </p>
              </button>
            </div>

            {agendaDisplay === "calendar" ? (
              <AdminAgendaCalendar
                granularity={calendarGranularity}
                onGranularityChange={(g) => loadCalendarAgenda(g, selectedDate)}
                anchorDate={selectedDate}
                onNavigate={(nextDate) =>
                  loadCalendarAgenda(calendarGranularity, nextDate)
                }
                appointments={calendarAppointments}
                blockedDates={blockedDates}
                services={services}
                settings={settings}
                loading={loadingAgenda}
                selectedAppointment={selectedCalAppt}
                onSelectAppointment={setSelectedCalAppt}
                updatingApptId={updatingApptId}
                onStatusChange={handleStatusChange}
                onReschedule={openRescheduleModal}
                onEditAppointment={openEditAppointmentModal}
                onAppointmentEdited={(saved) =>
                  handleAdminBookingSuccess(saved, "modified")
                }
                onDeleteCancelled={handleDeleteCancelledAppointment}
                onOpenDayList={(isoDate) => {
                  setAgendaDisplay("list");
                  setSelectedCalAppt(null);
                  loadListAgenda(isoDate, "day");
                }}
              />
            ) : (
              <>
                {/* Compact List Date Filter Controls */}
                <div className="flex flex-col gap-3 rounded-3xl border border-border bg-surface p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => shiftDate(-1)}
                      className="rounded-xl border border-border bg-bg/50 px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={() => loadListAgenda(getLocalTodayISO(), "day")}
                      className={`rounded-xl px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                        listMode === "day" &&
                        selectedDate === getLocalTodayISO()
                          ? "bg-primary text-primary-fg"
                          : "border border-border bg-bg/50 text-fg hover:bg-surface-muted"
                      }`}
                    >
                      Hoy
                    </button>
                    <button
                      type="button"
                      onClick={() => shiftDate(1)}
                      className="rounded-xl border border-border bg-bg/50 px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
                    >
                      →
                    </button>
                    <button
                      type="button"
                      onClick={() => loadListAgenda("ALL_UPCOMING", "upcoming")}
                      className={`rounded-xl px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                        listMode === "upcoming"
                          ? "bg-primary text-primary-fg"
                          : "border border-border bg-bg/50 text-fg hover:bg-surface-muted"
                      }`}
                    >
                      Próximas
                    </button>
                  </div>

                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => loadListAgenda(e.target.value, "day")}
                    className="w-full sm:w-auto rounded-xl border border-border bg-bg/50 px-3 py-1.5 text-xs font-medium text-fg focus:border-accent focus:outline-none"
                  />
                </div>

                {/* Appointments List */}
                <div>
                  <h2 className="mb-3 font-display text-xl sm:text-2xl font-semibold text-fg capitalize">
                    {listMode === "upcoming"
                      ? "Próximas citas programadas"
                      : listMode === "status_all"
                      ? `Todas las citas (${appointments.length})`
                      : listMode === "status_pending"
                      ? `Citas pendientes por confirmar (${appointments.length})`
                      : listMode === "status_confirmed"
                      ? `Citas confirmadas (${appointments.length})`
                      : listMode === "status_completed"
                      ? `Citas completadas (${appointments.length})`
                      : formatDateSpanish(selectedDate)}
                  </h2>

                  {loadingAgenda ? (
                    <div className="flex items-center justify-center gap-2 rounded-3xl border border-border bg-surface py-12 text-sm text-muted-fg">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Cargando agenda...
                    </div>
                  ) : appointments.length === 0 ? (
                    <div className="rounded-3xl border border-border bg-surface p-10 text-center">
                      <Calendar className="mx-auto h-8 w-8 text-muted-fg/60" />
                      <p className="mt-3 text-sm font-medium text-fg">
                        No hay citas registradas para esta vista.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3 min-w-0">
                      {appointments.map((appt) =>
                        inlineEditingApptId === appt.id ? (
                          <InlineAppointmentEditor
                            key={appt.id}
                            appointment={appt}
                            services={services}
                            blockedDates={blockedDates}
                            settings={settings}
                            onCancel={() => setInlineEditingApptId(null)}
                            onSaved={(saved) => {
                              setInlineEditingApptId(null);
                              handleAdminBookingSuccess(saved, "modified");
                            }}
                          />
                        ) : (
                          <div
                            key={appt.id}
                            className="relative flex min-w-0 max-w-full flex-col justify-between gap-3 overflow-hidden rounded-2xl border border-border bg-surface p-4 sm:p-5 shadow-xs lg:flex-row lg:items-center"
                          >
                            {/* Small Top-Right Edit Pencil (opens inline edit right on this card!) */}
                            <button
                              type="button"
                              onClick={() => setInlineEditingApptId(appt.id)}
                              title="Modificar reserva en esta tarjeta"
                              aria-label={`Modificar reserva de ${appt.client_name}`}
                              className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-lg border border-border/70 bg-bg/70 text-muted-fg transition hover:border-accent/50 hover:bg-accent/10 hover:text-accent cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>

                            <div className="min-w-0 flex-1 space-y-1 pr-9 lg:pr-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex items-center gap-1 rounded-lg bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-fg">
                                  <Clock className="h-3.5 w-3.5 text-accent" />
                                  {formatTime12h(appt.start_time)} –{" "}
                                  {formatTime12h(appt.end_time)}
                                </span>
                                {listMode !== "day" && (
                                  <span className="text-xs font-medium text-muted-fg capitalize break-words">
                                    {formatDateSpanish(appt.appointment_date)}
                                  </span>
                                )}
                                <StatusBadge status={appt.status} />
                                {appt.reminder_sent_at && (
                                  <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-surface-muted px-2 py-0.5 text-[10px] text-muted-fg">
                                    <Bell className="h-2.5 w-2.5 text-accent" />
                                    Recordatorio enviado
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                                <h3 className="text-sm sm:text-base font-semibold text-fg break-words">
                                  {appt.client_name}
                                </h3>
                                <span className="text-xs text-muted-fg break-all">
                                  {appt.client_email}
                                </span>
                              </div>

                              <p className="text-xs sm:text-sm text-fg break-words">
                                <strong>{appt.main_service_name}</strong> ·{" "}
                                {formatDuration(appt.total_duration_minutes)} ·{" "}
                                <span className="font-semibold whitespace-nowrap">
                                  {formatCurrency(
                                    Number(appt.total_price),
                                    settings.currency_code,
                                    settings.currency_locale
                                  )}
                                </span>
                              </p>

                              {Array.isArray(appt.addons) &&
                                appt.addons.length > 0 && (
                                  <p className="text-xs text-muted-fg break-words">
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
                                <p className="text-xs italic text-muted-fg break-words">
                                  Nota: “{appt.notes}”
                                </p>
                              )}
                            </div>

                          {/* Contextual Status Controls */}
                          <div className="flex flex-wrap items-center gap-2 border-t border-border/50 pt-3 lg:border-0 lg:pt-0 lg:pr-9 shrink-0">
                            {appt.status === "pending" && (
                              <button
                                type="button"
                                disabled={updatingApptId === appt.id}
                                onClick={() =>
                                  handleStatusChange(appt.id, "confirmed")
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-40 transition cursor-pointer"
                              >
                                <Check className="h-3.5 w-3.5" />
                                Confirmar
                              </button>
                            )}

                            {appt.status === "confirmed" && (
                              <button
                                type="button"
                                disabled={updatingApptId === appt.id}
                                onClick={() =>
                                  handleStatusChange(appt.id, "completed")
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-blue-800 disabled:opacity-40 transition cursor-pointer"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Completar
                              </button>
                            )}

                            {appt.status === "completed" && (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[11px] font-medium text-muted-fg">
                                  Cambiar a:
                                </span>
                                <button
                                  type="button"
                                  disabled={updatingApptId === appt.id}
                                  onClick={() =>
                                    handleStatusChange(appt.id, "confirmed")
                                  }
                                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-40 transition cursor-pointer"
                                >
                                  Confirmada
                                </button>
                                <button
                                  type="button"
                                  disabled={updatingApptId === appt.id}
                                  onClick={() =>
                                    handleStatusChange(appt.id, "pending")
                                  }
                                  className="inline-flex items-center gap-1 rounded-xl border border-amber-400 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-40 transition cursor-pointer"
                                >
                                  Pendiente
                                </button>
                                <button
                                  type="button"
                                  disabled={updatingApptId === appt.id}
                                  onClick={() =>
                                    handleStatusChange(appt.id, "cancelled")
                                  }
                                  className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-40 transition cursor-pointer"
                                >
                                  Cancelada
                                </button>
                              </div>
                            )}

                            {(appt.status === "pending" ||
                              appt.status === "confirmed") && (
                              <button
                                type="button"
                                disabled={updatingApptId === appt.id}
                                onClick={() =>
                                  handleStatusChange(appt.id, "cancelled")
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-900 hover:bg-rose-100 disabled:opacity-40 transition cursor-pointer"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Cancelar
                              </button>
                            )}

                            {appt.status === "cancelled" && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openRescheduleModal(appt)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-fg shadow-2xs hover:opacity-90 transition cursor-pointer"
                                >
                                  <RefreshCw className="h-3.5 w-3.5" />
                                  Reagendar
                                </button>
                                <button
                                  type="button"
                                  disabled={updatingApptId === appt.id}
                                  onClick={() =>
                                    handleDeleteCancelledAppointment(appt.id)
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-40 transition cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  Eliminar
                                </button>
                              </>
                            )}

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
                                  clientName: appt.client_name,
                                  clientEmail: appt.client_email,
                                  notes: appt.notes,
                                  timezone:
                                    settings.studio_timezone ||
                                    "America/Bogota",
                                  perspective: "admin",
                                }}
                              />
                            )}
                          </div>
                        </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              </>
            )}
          </section>
        )}

        {/* ==================== TAB 2: SERVICES INLINE CRUD ==================== */}
        {activeTab === "services" && (
          <section className="mt-6 space-y-6 sm:mt-8 min-w-0 max-w-full">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 sm:flex-1">
                <h2 className="font-display text-2xl font-semibold text-fg">
                  Catálogo de Servicios
                </h2>
                <p className="text-xs text-muted-fg">
                  Define el orden que verán tus clientas (por defecto mayor a
                  menor)
                  {serviceSort === "relevance"
                    ? " y usa las flechas ↑ ↓ para ajustar la relevancia."
                    : " o toca el lápiz para editar sobre la tarjeta."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <ServiceSortControl
                  value={serviceSort}
                  onChange={handleChangeServiceSort}
                />
                {isServiceSortDirty && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleSaveServiceSort}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-2 text-xs font-semibold text-primary-fg shadow-xs hover:opacity-90 disabled:opacity-50 transition cursor-pointer"
                  >
                    {isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Guardar orden
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openCreateService("main")}
                  className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 transition cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Servicio
                </button>
                <button
                  type="button"
                  onClick={() => openCreateService("addon")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-surface px-4 py-2 text-xs font-medium text-fg hover:bg-accent/10 transition cursor-pointer"
                >
                  <Plus className="h-4 w-4 text-accent" />
                  Adicional
                </button>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">
                Servicios Principales ({mainServices.length})
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {mainServices.map((service, idx) =>
                  editingServiceId === service.id ? (
                    <div key={service.id}>
                      {renderInlineServiceEditor(service)}
                    </div>
                  ) : (
                    <div
                      key={service.id}
                      className={`flex min-w-0 items-start justify-between gap-2.5 rounded-2xl border border-border bg-surface p-3.5 sm:p-4 transition hover:border-accent/50 ${
                        !service.is_active ? "opacity-60" : ""
                      }`}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-semibold text-sm text-fg break-words">
                            {service.name}
                          </p>
                          {!service.is_active && (
                            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] text-muted-fg">
                              Oculto
                            </span>
                          )}
                        </div>
                        {service.description && (
                          <p className="text-xs text-muted-fg break-words">
                            {service.description}
                          </p>
                        )}
                        <p className="text-xs font-medium text-fg pt-1">
                          {formatDuration(service.duration_minutes)} ·{" "}
                          {formatCurrency(
                            Number(service.price),
                            settings.currency_code,
                            settings.currency_locale
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {serviceSort === "relevance" && (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0 || isPending}
                              onClick={() => handleMoveService("main", idx, -1)}
                              title="Subir relevancia"
                              className="rounded-lg p-1.5 text-muted-fg hover:bg-surface-muted hover:text-fg disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === mainServices.length - 1 || isPending}
                              onClick={() => handleMoveService("main", idx, 1)}
                              title="Bajar relevancia"
                              className="rounded-lg p-1.5 text-muted-fg hover:bg-surface-muted hover:text-fg disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openInlineEditService(service)}
                          title="Editar aquí"
                          className="rounded-lg p-2 text-muted-fg hover:bg-accent/10 hover:text-accent cursor-pointer"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteService(service)}
                          title="Eliminar"
                          className="rounded-lg p-2 text-muted-fg hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">
                Adicionales y Diseños Extra ({addonServices.length})
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {addonServices.map((service, idx) =>
                  editingServiceId === service.id ? (
                    <div key={service.id}>
                      {renderInlineServiceEditor(service)}
                    </div>
                  ) : (
                    <div
                      key={service.id}
                      className={`flex min-w-0 items-start justify-between gap-2.5 rounded-2xl border border-border bg-surface p-3.5 sm:p-4 transition hover:border-accent/50 ${
                        !service.is_active ? "opacity-60" : ""
                      }`}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-semibold text-sm text-fg break-words">
                            {service.name}
                          </p>
                          {service.allow_quantity && (
                            <span className="rounded-full border border-border bg-bg px-2 py-0.5 text-[10px] text-muted-fg">
                              Por cantidad
                            </span>
                          )}
                          {!service.is_active && (
                            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] text-muted-fg">
                              Oculto
                            </span>
                          )}
                        </div>
                        {service.description && (
                          <p className="text-xs text-muted-fg break-words">
                            {service.description}
                          </p>
                        )}
                        <p className="text-xs font-medium text-fg">
                          +{formatDuration(service.duration_minutes)} ·{" "}
                          {formatCurrency(
                            Number(service.price),
                            settings.currency_code,
                            settings.currency_locale
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        {serviceSort === "relevance" && (
                          <>
                            <button
                              type="button"
                              disabled={idx === 0 || isPending}
                              onClick={() => handleMoveService("addon", idx, -1)}
                              title="Subir relevancia"
                              className="rounded-lg p-1.5 text-muted-fg hover:bg-surface-muted hover:text-fg disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === addonServices.length - 1 || isPending}
                              onClick={() => handleMoveService("addon", idx, 1)}
                              title="Bajar relevancia"
                              className="rounded-lg p-1.5 text-muted-fg hover:bg-surface-muted hover:text-fg disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => openInlineEditService(service)}
                          title="Editar aquí"
                          className="rounded-lg p-2 text-muted-fg hover:bg-accent/10 hover:text-accent cursor-pointer"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteService(service)}
                          title="Eliminar"
                          className="rounded-lg p-2 text-muted-fg hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Create New Service / Addon Modal Popup */}
            {creatingCategory && (
              <div
                className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
                onClick={cancelServiceEditor}
              >
                <div
                  className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-accent/25 bg-surface p-5 sm:p-6 shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  {renderInlineServiceEditor(undefined, true)}
                </div>
              </div>
            )}
          </section>
        )}

        {/* ==================== TAB 3: SCHEDULE, NOTICE, REMINDERS & BLOCKS (COLLAPSIBLE ACCORDIONS) ==================== */}
        {activeTab === "schedule" && (
          <section className="mt-6 space-y-3.5 sm:mt-8">
            <form onSubmit={handleSaveScheduleAndReminders} className="space-y-3.5">
              {/* Accordion 1: Días y Horario Laboral */}
              <div className="overflow-hidden rounded-3xl border border-border bg-surface shadow-xs">
                <button
                  type="button"
                  onClick={() =>
                    setOpenScheduleSection((prev) =>
                      prev === "hours" ? null : "hours"
                    )
                  }
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-surface-muted/40 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Clock className="h-4 w-4 text-accent shrink-0" />
                      <h2 className="font-display text-xl sm:text-2xl font-semibold text-fg">
                        Días y Horario Laboral
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-fg truncate">
                      {formatWorkingDaysSummary(workingDays)} ·{" "}
                      {formatTime12h(`${workStart}:00`)} –{" "}
                      {formatTime12h(`${workEnd}:00`)} · Bloques {slotInterval} min
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-muted-fg transition ${
                      openScheduleSection === "hours" ? "rotate-180 text-accent" : ""
                    }`}
                  />
                </button>

                {openScheduleSection === "hours" && (
                  <div className="space-y-4 border-t border-border/70 px-5 py-5">
                    <div>
                      <label className="mb-2 block text-xs font-medium text-muted-fg">
                        Días que laboras
                      </label>
                      <div className="flex flex-wrap gap-1.5 sm:gap-2">
                        {WEEKDAYS_ES.map((w) => {
                          const active = workingDays.includes(w.day);
                          return (
                            <button
                              key={w.day}
                              type="button"
                              onClick={() => toggleWorkingDay(w.day)}
                              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                                active
                                  ? "border-accent bg-accent text-accent-fg shadow-2xs"
                                  : "border-border bg-bg/50 text-muted-fg hover:border-accent/50 hover:text-fg"
                              }`}
                            >
                              {w.short}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-fg">
                          Inicio
                        </label>
                        <input
                          type="time"
                          value={workStart}
                          onChange={(e) => setWorkStart(e.target.value)}
                          className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-fg">
                          Cierre
                        </label>
                        <input
                          type="time"
                          value={workEnd}
                          onChange={(e) => setWorkEnd(e.target.value)}
                          className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-1">
                        <label className="mb-1 block text-xs font-medium text-muted-fg">
                          Bloques
                        </label>
                        <select
                          value={slotInterval}
                          onChange={(e) => setSlotInterval(Number(e.target.value))}
                          className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
                        >
                          <option value={15}>15 min</option>
                          <option value={30}>30 min</option>
                          <option value={60}>60 min</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      {isHoursDirty ? (
                        <button
                          type="submit"
                          disabled={isPending}
                          className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                        >
                          {isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Guardar horario
                        </button>
                      ) : (
                        <span className="text-[11px] text-muted-fg">
                          Sin cambios pendientes
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Accordion 2: Antelación para Clientas */}
              <div className="overflow-hidden rounded-3xl border border-border bg-surface shadow-xs">
                <button
                  type="button"
                  onClick={() =>
                    setOpenScheduleSection((prev) =>
                      prev === "notice" ? null : "notice"
                    )
                  }
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-surface-muted/40 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Calendar className="h-4 w-4 text-accent shrink-0" />
                      <h2 className="font-display text-xl sm:text-2xl font-semibold text-fg">
                        Antelación para Clientas
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-fg truncate">
                      Mínimo {minNoticeHours === 0 ? "inmediato" : `${minNoticeHours} h`} · Máximo{" "}
                      {maxAdvanceDays} días (admin sin límite)
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-muted-fg transition ${
                      openScheduleSection === "notice" ? "rotate-180 text-accent" : ""
                    }`}
                  />
                </button>

                {openScheduleSection === "notice" && (
                  <div className="space-y-4 border-t border-border/70 px-5 py-5">
                    <p className="text-xs text-muted-fg">
                      Controla con cuánto tiempo mínimo y máximo pueden agendar,
                      modificar o reagendar tus clientas.{" "}
                      <strong>Tú como admin no tienes límites.</strong>
                    </p>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-2xl border border-border bg-bg/35 p-3 space-y-2">
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-fg">
                          Antelación mínima (horas)
                        </label>
                        <div className="flex flex-wrap gap-1">
                          {MIN_NOTICE_PRESETS.map((p) => (
                            <button
                              key={p.value}
                              type="button"
                              onClick={() => setMinNoticeHours(p.value)}
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                                minNoticeHours === p.value
                                  ? "border-accent bg-accent text-accent-fg"
                                  : "border-border bg-surface text-fg"
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={720}
                          value={minNoticeHours}
                          onChange={(e) =>
                            setMinNoticeHours(
                              Math.max(0, Math.min(720, Number(e.target.value) || 0))
                            )
                          }
                          className="w-full rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-semibold text-fg"
                        />
                      </div>

                      <div className="rounded-2xl border border-border bg-bg/35 p-3 space-y-2">
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted-fg">
                          Antelación máxima (días)
                        </label>
                        <div className="flex flex-wrap gap-1">
                          {MAX_ADVANCE_PRESETS.map((p) => (
                            <button
                              key={p.value}
                              type="button"
                              onClick={() => setMaxAdvanceDays(p.value)}
                              className={`rounded-full border px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                                maxAdvanceDays === p.value
                                  ? "border-accent bg-accent text-accent-fg"
                                  : "border-border bg-surface text-fg"
                              }`}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                        <input
                          type="number"
                          min={1}
                          max={365}
                          value={maxAdvanceDays}
                          onChange={(e) =>
                            setMaxAdvanceDays(
                              Math.max(1, Math.min(365, Number(e.target.value) || 1))
                            )
                          }
                          className="w-full rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-semibold text-fg"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      {isNoticeDirty ? (
                        <button
                          type="submit"
                          disabled={isPending}
                          className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                        >
                          {isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Guardar antelación
                        </button>
                      ) : (
                        <span className="text-[11px] text-muted-fg">
                          Sin cambios pendientes
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Accordion 3: Recordatorios por Correo */}
              <div className="overflow-hidden rounded-3xl border border-border bg-surface shadow-xs">
                <button
                  type="button"
                  onClick={() =>
                    setOpenScheduleSection((prev) =>
                      prev === "reminders" ? null : "reminders"
                    )
                  }
                  className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-surface-muted/40 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Bell className="h-4 w-4 text-accent shrink-0" />
                      <h2 className="font-display text-xl sm:text-2xl font-semibold text-fg">
                        Recordatorios por Correo
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-fg truncate">
                      {reminderEnabled
                        ? `Activos · ${reminderHours} h antes de la cita`
                        : "Pausados"}
                    </p>
                  </div>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-muted-fg transition ${
                      openScheduleSection === "reminders"
                        ? "rotate-180 text-accent"
                        : ""
                    }`}
                  />
                </button>

                {openScheduleSection === "reminders" && (
                  <div className="space-y-4 border-t border-border/70 px-5 py-5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-muted-fg">
                        Envía un recordatorio automático antes de cada cita
                        programada.
                      </p>
                      <label className="inline-flex shrink-0 items-center gap-2 text-xs font-medium text-fg cursor-pointer">
                        <input
                          type="checkbox"
                          checked={reminderEnabled}
                          onChange={(e) => setReminderEnabled(e.target.checked)}
                          className="h-4 w-4 accent-accent rounded"
                        />
                        {reminderEnabled ? "Activos" : "Pausados"}
                      </label>
                    </div>

                    <div
                      className={
                        !reminderEnabled ? "opacity-50 pointer-events-none" : ""
                      }
                    >
                      <div className="flex flex-wrap gap-1.5">
                        {REMINDER_PRESET_HOURS.map((preset) => (
                          <button
                            key={preset.value}
                            type="button"
                            onClick={() => setReminderHours(preset.value)}
                            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition cursor-pointer ${
                              reminderHours === preset.value
                                ? "border-accent bg-accent text-accent-fg"
                                : "border-border bg-bg/50 text-fg hover:border-accent/60"
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                        <input
                          type="number"
                          min={1}
                          max={168}
                          value={reminderHours}
                          onChange={(e) =>
                            setReminderHours(
                              Math.max(
                                1,
                                Math.min(168, Number(e.target.value) || 1)
                              )
                            )
                          }
                          aria-label="Horas antes del recordatorio"
                          className="w-20 rounded-full border border-border bg-bg/50 px-3 py-1 text-center text-xs font-semibold text-fg"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <button
                        type="button"
                        disabled={runningReminders}
                        onClick={handleRunRemindersNow}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/10 px-4 py-2.5 text-xs font-semibold text-accent hover:bg-accent hover:text-accent-fg transition disabled:opacity-50 cursor-pointer"
                      >
                        {runningReminders ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        Probar recordatorios ahora
                      </button>

                      {isRemindersDirty ? (
                        <button
                          type="submit"
                          disabled={isPending}
                          className="inline-flex items-center gap-2 rounded-xl bg-accent px-5 py-2.5 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                        >
                          {isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          Guardar recordatorios
                        </button>
                      ) : (
                        <span className="text-[11px] text-muted-fg">
                          Sin cambios pendientes
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </form>

            {/* Accordion 4: Bloqueos de Fechas y Horarios */}
            <div className="overflow-hidden rounded-3xl border border-border bg-surface shadow-xs">
              <button
                type="button"
                onClick={() =>
                  setOpenScheduleSection((prev) =>
                    prev === "blocks" ? null : "blocks"
                  )
                }
                className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-surface-muted/40 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <CalendarOff className="h-4 w-4 text-accent shrink-0" />
                    <h2 className="font-display text-xl sm:text-2xl font-semibold text-fg">
                      Bloqueos de Fechas y Horarios
                    </h2>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-fg truncate">
                    {blockedDates.length === 0
                      ? "Sin bloqueos activos"
                      : `${blockedDates.length} bloqueo(s) activo(s) · Crear, editar o notificar`}
                  </p>
                </div>
                <ChevronDown
                  className={`h-5 w-5 shrink-0 text-muted-fg transition ${
                    openScheduleSection === "blocks" ? "rotate-180 text-accent" : ""
                  }`}
                />
              </button>

              {openScheduleSection === "blocks" && (
                <div className="grid gap-6 border-t border-border/70 p-5 sm:p-6 lg:grid-cols-12">
                  <form
                    onSubmit={handleAddBlock}
                    className="rounded-2xl border border-border bg-bg/35 p-4 sm:p-5 space-y-4 lg:col-span-5 self-start"
                  >
                    <div>
                      <h3 className="font-display text-xl font-semibold text-fg">
                        Nuevo bloqueo
                      </h3>
                      <p className="mt-0.5 text-xs text-muted-fg">
                        Bloquea vacaciones completas o franjas horarias específicas.
                      </p>
                    </div>

                <div className="grid grid-cols-2 rounded-xl border border-accent/25 bg-surface-muted p-1 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      setBlockType("full_day");
                      setBlockReason("Vacaciones");
                    }}
                    className={`rounded-lg py-2 transition cursor-pointer ${
                      blockType === "full_day"
                        ? "bg-accent text-accent-fg shadow-xs"
                        : "text-muted-fg hover:text-fg"
                    }`}
                  >
                    Día(s) completo(s)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBlockType("time_range");
                      setBlockReason("Horario no disponible");
                    }}
                    className={`rounded-lg py-2 transition cursor-pointer ${
                      blockType === "time_range"
                        ? "bg-accent text-accent-fg shadow-xs"
                        : "text-muted-fg hover:text-fg"
                    }`}
                  >
                    Rango de horas
                  </button>
                </div>

                {blockType === "full_day" ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-fg">
                        Desde fecha
                      </label>
                      <input
                        type="date"
                        required
                        value={blockStart}
                        onChange={(e) => {
                          setBlockStart(e.target.value);
                          if (blockEnd < e.target.value)
                            setBlockEnd(e.target.value);
                        }}
                        className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-fg">
                        Hasta fecha
                      </label>
                      <input
                        type="date"
                        required
                        min={blockStart}
                        value={blockEnd}
                        onChange={(e) => setBlockEnd(e.target.value)}
                        className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-muted-fg">
                        Fecha
                      </label>
                      <input
                        type="date"
                        required
                        value={blockStart}
                        onChange={(e) => setBlockStart(e.target.value)}
                        className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-fg">
                          Hora inicio
                        </label>
                        <input
                          type="time"
                          required
                          value={blockTimeStart}
                          onChange={(e) => setBlockTimeStart(e.target.value)}
                          className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium text-muted-fg">
                          Hora fin
                        </label>
                        <input
                          type="time"
                          required
                          value={blockTimeEnd}
                          onChange={(e) => setBlockTimeEnd(e.target.value)}
                          className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                )}

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-fg">
                    Motivo
                  </label>
                  <input
                    type="text"
                    required
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder={
                      blockType === "full_day"
                        ? "Ej. Vacaciones, Festivo..."
                        : "Ej. Almuerzo, Cita médica..."
                    }
                    className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </div>

                {/* Visibility & Broadcast Options */}
                <div className="space-y-2.5 rounded-2xl border border-border/80 bg-bg/40 p-3.5 text-xs">
                  <label className="flex items-start gap-2.5 text-fg cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={blockShowReason}
                      onChange={(e) => setBlockShowReason(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-border accent-accent cursor-pointer"
                    />
                    <span>
                      <strong className="font-semibold">
                        Mostrar motivo a las clientas
                      </strong>
                      <span className="block text-[11px] text-muted-fg">
                        Si lo dejas desmarcado, las clientas solo verán que no
                        hay disponibilidad sin conocer el motivo.
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 border-t border-border/60 pt-2.5 text-fg cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={blockNotifyClients}
                      onChange={(e) => setBlockNotifyClients(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded border-border accent-accent cursor-pointer"
                    />
                    <span>
                      <strong className="font-semibold">
                        Notificar por correo a todas mis clientas registradas
                      </strong>
                      <span className="block text-[11px] text-muted-fg">
                        Envía un aviso de cierre/horario bloqueado (solo incluye
                        el motivo si marcaste la casilla anterior).
                      </span>
                    </span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isPending}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-xs font-medium text-primary-fg hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CalendarOff className="h-4 w-4" />
                  )}
                  {blockType === "full_day"
                    ? "Bloquear día(s)"
                    : "Bloquear rango de horas"}
                </button>
              </form>

              <div className="rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-xs lg:col-span-7">
                <h3 className="font-display text-2xl font-semibold text-fg">
                  Bloqueos activos ({blockedDates.length})
                </h3>
                {blockedDates.length === 0 ? (
                  <p className="mt-4 text-sm text-muted-fg">
                    No tienes bloqueos configurados actualmente.
                  </p>
                ) : (
                  <div className="mt-4 divide-y divide-border/70">
                    {blockedDates.map((item) =>
                      editingBlockId === item.id ? (
                        <form
                          key={item.id}
                          onSubmit={handleSaveEditBlock}
                          className="my-2 rounded-2xl border-2 border-accent bg-bg/40 p-4 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                              Editando bloqueo
                            </p>
                            <button
                              type="button"
                              onClick={cancelEditBlock}
                              className="rounded-full p-1 text-muted-fg hover:bg-surface-muted cursor-pointer"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>

                          <div className="grid grid-cols-2 rounded-xl border border-accent/25 bg-surface-muted p-1 text-xs font-medium">
                            <button
                              type="button"
                              onClick={() => setEditBlockType("full_day")}
                              className={`rounded-lg py-1.5 transition cursor-pointer ${
                                editBlockType === "full_day"
                                  ? "bg-accent text-accent-fg shadow-xs"
                                  : "text-muted-fg hover:text-fg"
                              }`}
                            >
                              Todo el día
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditBlockType("time_range")}
                              className={`rounded-lg py-1.5 transition cursor-pointer ${
                                editBlockType === "time_range"
                                  ? "bg-accent text-accent-fg shadow-xs"
                                  : "text-muted-fg hover:text-fg"
                              }`}
                            >
                              Rango de horas
                            </button>
                          </div>

                          <div className="grid gap-3 sm:grid-cols-3">
                            <div
                              className={
                                editBlockType === "full_day" ? "sm:col-span-3" : ""
                              }
                            >
                              <label className="mb-1 block text-[11px] font-medium text-muted-fg">
                                Fecha
                              </label>
                              <input
                                type="date"
                                required
                                value={editBlockDate}
                                onChange={(e) => setEditBlockDate(e.target.value)}
                                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                              />
                            </div>

                            {editBlockType === "time_range" && (
                              <>
                                <div>
                                  <label className="mb-1 block text-[11px] font-medium text-muted-fg">
                                    Inicio
                                  </label>
                                  <input
                                    type="time"
                                    required
                                    value={editBlockTimeStart}
                                    onChange={(e) =>
                                      setEditBlockTimeStart(e.target.value)
                                    }
                                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                                  />
                                </div>
                                <div>
                                  <label className="mb-1 block text-[11px] font-medium text-muted-fg">
                                    Fin
                                  </label>
                                  <input
                                    type="time"
                                    required
                                    value={editBlockTimeEnd}
                                    onChange={(e) =>
                                      setEditBlockTimeEnd(e.target.value)
                                    }
                                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                                  />
                                </div>
                              </>
                            )}
                          </div>

                          <div>
                            <label className="mb-1 block text-[11px] font-medium text-muted-fg">
                              Motivo
                            </label>
                            <input
                              type="text"
                              required
                              value={editBlockReason}
                              onChange={(e) => setEditBlockReason(e.target.value)}
                              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                            />
                          </div>

                          <div className="flex flex-col gap-2 text-xs">
                            <label className="inline-flex items-center gap-2 text-fg cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editBlockShowReason}
                                onChange={(e) =>
                                  setEditBlockShowReason(e.target.checked)
                                }
                                className="h-4 w-4 rounded border-border accent-accent"
                              />
                              Mostrar motivo a las clientas
                            </label>
                            <label className="inline-flex items-center gap-2 text-fg cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editBlockNotifyClients}
                                onChange={(e) =>
                                  setEditBlockNotifyClients(e.target.checked)
                                }
                                className="h-4 w-4 rounded border-border accent-accent"
                              />
                              Notificar actualización por correo a todas mis
                              clientas
                            </label>
                          </div>

                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={cancelEditBlock}
                              className="rounded-xl border border-border px-3.5 py-1.5 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
                            >
                              Cancelar
                            </button>
                            {isBlockEditDirty ? (
                              <button
                                type="submit"
                                disabled={isPending}
                                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-1.5 text-xs font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50 cursor-pointer"
                              >
                                {isPending && (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                )}
                                Guardar cambios
                              </button>
                            ) : (
                              <span className="text-[11px] text-muted-fg px-2">
                                Sin cambios
                              </span>
                            )}
                          </div>
                        </form>
                      ) : (
                        <div
                          key={item.id}
                          className="flex flex-col gap-2.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-medium text-fg capitalize">
                                {formatDateSpanish(item.blocked_date)}
                              </p>
                              {item.start_time && item.end_time ? (
                                <span className="rounded-full border border-accent/35 bg-accent/10 px-2.5 py-0.5 text-[11px] font-semibold text-accent">
                                  {formatTime12h(item.start_time)} –{" "}
                                  {formatTime12h(item.end_time)}
                                </span>
                              ) : (
                                <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
                                  Todo el día
                                </span>
                              )}
                              {item.show_reason_to_client ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-900">
                                  <Eye className="h-3 w-3" />
                                  Motivo visible
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-muted-fg">
                                  <EyeOff className="h-3 w-3" />
                                  Motivo privado
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-fg truncate">
                              {item.blocked_date} · {item.reason}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={notifyingBlockId === item.id}
                              onClick={() => handleNotifyClientsForBlock(item)}
                              title="Notificar a todas las clientas registradas"
                              className="inline-flex items-center gap-1 rounded-full border border-accent/35 bg-accent/10 px-2.5 py-1.5 text-xs font-medium text-accent hover:bg-accent hover:text-accent-fg transition disabled:opacity-50 cursor-pointer"
                            >
                              {notifyingBlockId === item.id ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5" />
                              )}
                              <span className="hidden sm:inline">Notificar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditBlock(item)}
                              title="Editar bloqueo"
                              className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-accent/10 hover:text-accent hover:border-accent/40 transition cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                              <span className="hidden sm:inline">Editar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveBlockedDate(item.id)}
                              title="Desbloquear"
                              className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-1.5 text-xs font-medium text-fg hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 transition cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* ==================== TAB: INVENTORY / SUPPLIES MANAGEMENT ==================== */}
        {activeTab === "inventory" && (
          <AdminInventoryPanel
            items={inventoryItems}
            movements={inventoryMovements}
            loading={loadingInventory}
            settings={settings}
            onRefresh={loadInventory}
            onItemsChange={setInventoryItems}
            onMovementAdded={(mov) =>
              setInventoryMovements((prev) => [mov, ...prev].slice(0, 60))
            }
            onNotify={notify}
          />
        )}

        {/* ==================== TAB: CLIENTS DIRECTORY ==================== */}
        {activeTab === "clients" && (
          <AdminClientsPanel
            clients={clients}
            loading={loadingClients}
            settings={settings}
            onRefresh={loadClients}
            onBookForClient={openBookForClientModal}
            onNotify={notify}
          />
        )}

        {/* ==================== TAB 4: PROMOTIONS, VOUCHERS & LOYALTY CLUB ==================== */}
        {activeTab === "promotions" && (
          <div className="mt-6 space-y-4 sm:mt-8">
            <div className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border border-border bg-surface p-1.5">
              <button
                type="button"
                onClick={() => setPromosSubTab("promos")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                  promosSubTab === "promos"
                    ? "bg-primary text-primary-fg shadow-2xs"
                    : "text-muted-fg hover:bg-surface-muted hover:text-fg"
                }`}
              >
                <Gift className="h-3.5 w-3.5" />
                Bonos y Avisos
              </button>
              <button
                type="button"
                onClick={() => setPromosSubTab("loyalty")}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                  promosSubTab === "loyalty"
                    ? "bg-primary text-primary-fg shadow-2xs"
                    : "text-muted-fg hover:bg-surface-muted hover:text-fg"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                Club Fidelidad, Sellos y Cumpleaños
              </button>
            </div>

            {promosSubTab === "promos" ? (
              <AdminPromotionsPanel
                promotions={promotions}
                announcements={announcements}
                clientStats={promoClientStats}
                loading={loadingPromos}
                settings={settings}
                onPromotionsChange={setPromotions}
                onAnnouncementCreated={(item) =>
                  setAnnouncements((prev) => [item, ...prev])
                }
                onAnnouncementUpdated={(updated) =>
                  setAnnouncements((prev) =>
                    prev.map((a) => (a.id === updated.id ? updated : a))
                  )
                }
                onNotify={notify}
              />
            ) : (
              <AdminLoyaltyPanel
                settings={settings}
                services={services}
                onSettingsUpdated={(updated) => {
                  setSettings(updated);
                  router.refresh();
                }}
                onNotify={notify}
              />
            )}
          </div>
        )}

        {/* ==================== TAB 5: VISIT ANALYTICS ==================== */}
        {activeTab === "analytics" && (
          <AdminAnalyticsPanel
            analytics={analytics}
            loading={loadingAnalytics}
            settings={settings}
            onRefresh={loadAnalytics}
          />
        )}

        {/* ==================== TAB 6: ADVANCED BRANDING, PAYMENT KEY & THEME STUDIO ==================== */}
        {activeTab === "branding" && (
          <div className="mt-6 space-y-4 sm:mt-8 min-w-0 max-w-full">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 sm:flex-1">
                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-fg">
                  Marca, Tema y Llave de Pago
                </h2>
                <p className="mt-0.5 text-xs text-muted-fg">
                  Despliega cada sección o usa “Desplegar todo” para configurar
                  tu llave de pago, colores, tipografía y temporada.
                </p>
              </div>
              <div className="shrink-0 self-start sm:self-center">
                <ExpandCollapseAllButton
                  allExpanded={brandingExpandAll.open}
                  onToggle={handleToggleAllBrandingSections}
                />
              </div>
            </div>

            {/* Collapsible Payment Key Settings Card (visible to clients for 1-click copy) */}
            <CollapsibleSection
              title="Llave de Pago para Clientas"
              subtitle={
                settings.payment_key
                  ? `${settings.payment_key_label || "Llave de pago"}: ${settings.payment_key}`
                  : "Configura tu llave (Bre-B, Nequi, Daviplata) para que tus clientas la copien en 1 clic."
              }
              icon={<KeyRound className="h-4 w-4" />}
              open={openPaymentKeyCard}
              onToggle={() => setOpenPaymentKeyCard((v) => !v)}
              bodyClassName="space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-fg">
                  Las clientas verán un botón para copiar tu llave (Bre-B,
                  Nequi, Daviplata o llave bancaria) al reservar y en sus citas.
                </p>
                {(paymentKeyLabel.trim() !==
                  (settings.payment_key_label || "Llave de pago") ||
                  paymentKeyValue.trim() !== (settings.payment_key || "") ||
                  paymentInstructions.trim() !==
                    (settings.payment_instructions || "")) && (
                  <button
                    type="button"
                    disabled={savingPaymentKey}
                    onClick={async () => {
                      setSavingPaymentKey(true);
                      const res = await updatePaymentKeyAction({
                        payment_key_label: paymentKeyLabel,
                        payment_key: paymentKeyValue,
                        payment_instructions: paymentInstructions,
                      });
                      setSavingPaymentKey(false);
                      if (!res.ok) {
                        notify("error", res.error);
                        return;
                      }
                      setSettings(res.settings);
                      setPaymentKeyLabel(
                        res.settings.payment_key_label || "Llave de pago"
                      );
                      setPaymentKeyValue(res.settings.payment_key || "");
                      setPaymentInstructions(
                        res.settings.payment_instructions || ""
                      );
                      notify(
                        "success",
                        "¡Llave de pago actualizada para tus clientas!"
                      );
                      router.refresh();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {savingPaymentKey ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Guardar llave
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-muted-fg">
                    Etiqueta / Medio de pago
                  </span>
                  <input
                    type="text"
                    value={paymentKeyLabel}
                    onChange={(e) => setPaymentKeyLabel(e.target.value)}
                    placeholder="Ej. Llave Bre-B / Nequi"
                    className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-muted-fg">
                    Llave para copiar
                  </span>
                  <input
                    type="text"
                    value={paymentKeyValue}
                    onChange={(e) => setPaymentKeyValue(e.target.value)}
                    placeholder="Ej. 3001234567 o @ameliastudio"
                    className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm font-mono text-fg focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-muted-fg">
                    Instrucción breve (opcional)
                  </span>
                  <input
                    type="text"
                    value={paymentInstructions}
                    onChange={(e) => setPaymentInstructions(e.target.value)}
                    placeholder="Ej. Envía comprobante por WhatsApp"
                    className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </label>
              </div>
            </CollapsibleSection>

            {/* Self-Service SMTP & Notification Email Module (with built-in Gmail manual + test button) */}
            <AdminEmailSettingsCard
              settings={settings}
              open={openEmailSettingsCard}
              onToggle={() => setOpenEmailSettingsCard((v) => !v)}
              onSettingsUpdated={(updated) => {
                setSettings(updated);
                setBrandingDraft((prev) => ({
                  ...prev,
                  notificationEmail: updated.notification_email,
                }));
                router.refresh();
              }}
              onNotify={notify}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface p-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBrandingStudioMode("modular")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                    brandingStudioMode === "modular"
                      ? "bg-primary text-primary-fg shadow-2xs"
                      : "text-muted-fg hover:bg-surface-muted hover:text-fg"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Estudio Modular v2 (Portada &amp; Natural Spa)
                </button>
                <button
                  type="button"
                  onClick={() => setBrandingStudioMode("classic")}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                    brandingStudioMode === "classic"
                      ? "bg-primary text-primary-fg shadow-2xs"
                      : "text-muted-fg hover:bg-surface-muted hover:text-fg"
                  }`}
                >
                  <Palette className="h-3.5 w-3.5" />
                  Estudio Clásico (v1, Moneda y Correo)
                </button>
              </div>
              <Link
                href="/?preview=1"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-bg/70 px-3 py-1.5 text-xs font-semibold text-fg hover:border-accent transition"
              >
                <ExternalLink className="h-3.5 w-3.5 text-accent" />
                Ver portada pública
              </Link>
            </div>

            {brandingStudioMode === "modular" ? (
              <AdminModularThemeStudio
                settings={settings}
                isDevEnvironment={isDevEnvironment}
                sampleServices={services}
                onSettingsUpdated={(updated) => {
                  setSettings(updated);
                  router.refresh();
                }}
                onNotify={notify}
              />
            ) : (
              <AdminBrandingStudio
                draft={brandingDraft}
                onChange={(patch) =>
                  setBrandingDraft((prev) => ({ ...prev, ...patch }))
                }
                onPreviewLive={applyLiveThemeFromDraft}
                onLogoUpload={handleLogoUpload}
                uploadingLogo={uploadingLogo}
                isDirty={isBrandingDirty}
                isPending={isPending}
                onSubmit={handleSaveBranding}
                onNotify={notify}
                sampleServices={services}
                settings={settings}
                expandAllSignal={brandingExpandAll}
              />
            )}
          </div>
        )}
      </main>

      {/* Admin Book / Reschedule / Edit Modal (No Notice Restrictions) */}
      <AdminBookingModal
        open={bookingModalOpen}
        onClose={() => {
          setBookingModalOpen(false);
          setRescheduleTarget(null);
          setEditingApptTarget(null);
          setPrefilledClientTarget(null);
        }}
        rescheduleFrom={rescheduleTarget}
        editingAppointment={editingApptTarget}
        prefilledClient={prefilledClientTarget}
        services={services}
        blockedDates={blockedDates}
        settings={settings}
        onSuccess={handleAdminBookingSuccess}
      />

      {/* Share Link & QR Code Modal */}
      <ShareStudioModal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        brandName={brandingDraft.brandName || settings.brand_name}
        brandTagline={brandingDraft.brandTagline || settings.brand_tagline}
      />

      {/* Explicit Save Confirmation Modal */}
      {confirmSaveModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setConfirmSaveModal(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-border bg-surface p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <h3 className="font-display text-xl font-semibold text-fg">
                  {confirmSaveModal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmSaveModal(null)}
                className="rounded-full p-1.5 text-muted-fg hover:bg-surface-muted cursor-pointer"
                aria-label="Cerrar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-sm leading-relaxed text-muted-fg">
              {confirmSaveModal.description}
            </p>

            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmSaveModal(null)}
                className="rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-fg hover:bg-surface-muted transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = confirmSaveModal.onConfirm;
                  setConfirmSaveModal(null);
                  fn();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent px-5 py-2.5 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 transition cursor-pointer"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {confirmSaveModal.confirmLabel || "Sí, guardar cambios"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
