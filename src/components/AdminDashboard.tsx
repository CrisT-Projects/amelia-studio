"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Calendar,
  CalendarOff,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Loader2,
  LogOut,
  Palette,
  Plus,
  RotateCcw,
  Scissors,
  Trash2,
  Upload,
  X,
  XCircle,
  AlertCircle,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  formatDateSpanish,
  formatTime12h,
  getLocalTodayISO,
} from "@/lib/availability";
import {
  CURRENCY_OPTIONS,
  THEME_PRESETS,
  formatCurrency,
  formatDuration,
  resolveThemeVariables,
} from "@/lib/themes";
import { BrandMark } from "@/components/BrandMark";
import { StatusBadge } from "@/components/StatusBadge";
import {
  addBlockedDateRangeAction,
  deleteServiceAction,
  getAppointmentsByDateAction,
  removeBlockedDateAction,
  updateAppointmentStatusAction,
  updateSiteSettingsAction,
  upsertServiceAction,
} from "@/app/admin/actions";
import type {
  Appointment,
  AppointmentStatus,
  BlockedDate,
  Profile,
  Service,
  ServiceCategory,
  SiteSettings,
  ThemePresetId,
} from "@/lib/types";

type AdminTab = "agenda" | "services" | "blocked" | "branding";

interface AdminDashboardProps {
  profile: Profile;
  initialSettings: SiteSettings;
  initialDate: string;
  initialAppointments: Appointment[];
  initialServices: Service[];
  initialBlockedDates: BlockedDate[];
}

export function AdminDashboard({
  profile,
  initialSettings,
  initialDate,
  initialAppointments,
  initialServices,
  initialBlockedDates,
}: AdminDashboardProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<AdminTab>("agenda");
  const [settings, setSettings] = useState<SiteSettings>(initialSettings);

  // Agenda state
  const [selectedDate, setSelectedDate] = useState<string>(initialDate);
  const [viewMode, setViewMode] = useState<"day" | "upcoming">("day");
  const [appointments, setAppointments] = useState<Appointment[]>(initialAppointments);
  const [loadingAgenda, setLoadingAgenda] = useState<boolean>(false);
  const [updatingApptId, setUpdatingApptId] = useState<string | null>(null);

  // Services CRUD state
  const [services, setServices] = useState<Service[]>(initialServices);
  const [editingService, setEditingService] = useState<Service | null>(null);
  const [showServiceForm, setShowServiceForm] = useState<boolean>(false);
  const [svcName, setSvcName] = useState("");
  const [svcDescription, setSvcDescription] = useState("");
  const [svcCategory, setSvcCategory] = useState<ServiceCategory>("main");
  const [svcDuration, setSvcDuration] = useState(60);
  const [svcPrice, setSvcPrice] = useState(45000);
  const [svcAllowQty, setSvcAllowQty] = useState(false);
  const [svcActive, setSvcActive] = useState(true);

  // Blocked dates state
  const [blockedDates, setBlockedDates] = useState<BlockedDate[]>(initialBlockedDates);
  const [blockStart, setBlockStart] = useState<string>(getLocalTodayISO());
  const [blockEnd, setBlockEnd] = useState<string>(getLocalTodayISO());
  const [blockReason, setBlockReason] = useState<string>("Vacaciones");

  // Branding & Theme state
  const [brandName, setBrandName] = useState(initialSettings.brand_name);
  const [brandTagline, setBrandTagline] = useState(initialSettings.brand_tagline);
  const [logoUrl, setLogoUrl] = useState(initialSettings.logo_url);
  const [themePreset, setThemePreset] = useState<ThemePresetId>(
    initialSettings.theme_preset
  );
  const [customPrimary, setCustomPrimary] = useState(
    initialSettings.custom_primary ?? ""
  );
  const [customAccent, setCustomAccent] = useState(
    initialSettings.custom_accent ?? ""
  );
  const [customBg, setCustomBg] = useState(initialSettings.custom_background ?? "");
  const [currencyCode, setCurrencyCode] = useState(initialSettings.currency_code);
  const [currencyLocale, setCurrencyLocale] = useState(initialSettings.currency_locale);
  const [notificationEmail, setNotificationEmail] = useState(
    initialSettings.notification_email
  );
  const [workStart, setWorkStart] = useState(
    initialSettings.work_start_time.slice(0, 5)
  );
  const [workEnd, setWorkEnd] = useState(initialSettings.work_end_time.slice(0, 5));
  const [slotInterval, setSlotInterval] = useState(
    initialSettings.slot_interval_minutes
  );
  const [uploadingLogo, setUploadingLogo] = useState(false);

  const [toast, setToast] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function notify(type: "success" | "error", message: string) {
    setToast({ type, message });
  }

  // Apply live theme preview directly to document root
  function previewTheme(partial: Partial<SiteSettings>) {
    const merged: Partial<SiteSettings> = {
      theme_preset: partial.theme_preset ?? themePreset,
      custom_primary:
        partial.custom_primary !== undefined
          ? partial.custom_primary
          : customPrimary || null,
      custom_accent:
        partial.custom_accent !== undefined
          ? partial.custom_accent
          : customAccent || null,
      custom_background:
        partial.custom_background !== undefined
          ? partial.custom_background
          : customBg || null,
    };
    const vars = resolveThemeVariables(merged);
    const root = document.documentElement;
    Object.entries(vars).forEach(([key, value]) => {
      root.style.setProperty(key, value);
    });
  }

  // Agenda handlers
  async function loadAgenda(dateOrMode: string, mode: "day" | "upcoming" = "day") {
    setLoadingAgenda(true);
    setViewMode(mode);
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

  function shiftDate(days: number) {
    const [y, m, d] = selectedDate.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + days);
    const nextIso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
      2,
      "0"
    )}-${String(dt.getDate()).padStart(2, "0")}`;
    loadAgenda(nextIso, "day");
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
      notify("success", "Estado de la cita actualizado correctamente.");
    } else {
      notify("error", res.error);
    }
    setUpdatingApptId(null);
  }

  // Agenda KPIs
  const agendaStats = useMemo(() => {
    const active = appointments.filter((a) => a.status !== "cancelled");
    const pending = appointments.filter((a) => a.status === "pending").length;
    const confirmed = appointments.filter((a) => a.status === "confirmed").length;
    const revenue = active.reduce((sum, a) => sum + Number(a.total_price), 0);
    return { total: appointments.length, pending, confirmed, revenue };
  }, [appointments]);

  // Service CRUD handlers
  function openCreateService(category: ServiceCategory = "main") {
    setEditingService(null);
    setSvcName("");
    setSvcDescription("");
    setSvcCategory(category);
    setSvcDuration(category === "main" ? 60 : 15);
    setSvcPrice(category === "main" ? 45000 : 10000);
    setSvcAllowQty(category === "addon");
    setSvcActive(true);
    setShowServiceForm(true);
  }

  function openEditService(service: Service) {
    setEditingService(service);
    setSvcName(service.name);
    setSvcDescription(service.description);
    setSvcCategory(service.category);
    setSvcDuration(service.duration_minutes);
    setSvcPrice(Number(service.price));
    setSvcAllowQty(service.allow_quantity);
    setSvcActive(service.is_active);
    setShowServiceForm(true);
  }

  function handleSaveService(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertServiceAction({
        id: editingService?.id,
        name: svcName,
        description: svcDescription,
        category: svcCategory,
        duration_minutes: Number(svcDuration),
        price: Number(svcPrice),
        allow_quantity: svcAllowQty,
        is_active: svcActive,
        sort_order: editingService?.sort_order,
      });

      if (!res.ok) {
        notify("error", res.error);
        return;
      }

      if (editingService) {
        setServices((prev) =>
          prev.map((s) => (s.id === res.service.id ? res.service : s))
        );
        notify("success", `Servicio "${res.service.name}" actualizado.`);
      } else {
        setServices((prev) => [...prev, res.service]);
        notify("success", `Servicio "${res.service.name}" creado.`);
      }
      setShowServiceForm(false);
      setEditingService(null);
    });
  }

  function handleDeleteService(service: Service) {
    if (
      !window.confirm(
        `¿Seguro que deseas eliminar "${service.name}" del catálogo? Las citas anteriores conservarán su historial.`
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
      notify("success", `Servicio "${service.name}" eliminado.`);
    });
  }

  // Blocked dates handlers
  function handleAddBlockedDates(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await addBlockedDateRangeAction(
        blockStart,
        blockEnd || blockStart,
        blockReason
      );
      if (!res.ok) {
        notify("error", res.error);
        return;
      }
      setBlockedDates((prev) => {
        const map = new Map(prev.map((b) => [b.blocked_date, b]));
        res.added.forEach((b) => map.set(b.blocked_date, b));
        return Array.from(map.values()).sort((a, b) =>
          a.blocked_date.localeCompare(b.blocked_date)
        );
      });
      notify(
        "success",
        `Se bloquearon ${res.added.length} día(s) correctamente.`
      );
    });
  }

  function handleRemoveBlockedDate(id: string) {
    startTransition(async () => {
      const res = await removeBlockedDateAction(id);
      if (!res.ok) {
        notify("error", res.error);
        return;
      }
      setBlockedDates((prev) => prev.filter((b) => b.id !== id));
      notify("success", "Día desbloqueado. Ya está disponible para reservas.");
    });
  }

  // Logo upload to Supabase Storage
  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      notify("error", "El archivo debe pesar menos de 5 MB.");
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

      setLogoUrl(publicUrl);
      notify(
        "success",
        'Logo cargado. Haz clic en "Guardar marca y tema" para aplicarlo.'
      );
    } catch {
      notify("error", "No se pudo subir la imagen.");
    } finally {
      setUploadingLogo(false);
    }
  }

  function handleSaveBranding(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await updateSiteSettingsAction({
        brand_name: brandName,
        brand_tagline: brandTagline,
        logo_url: logoUrl,
        theme_preset: themePreset,
        custom_primary: customPrimary || null,
        custom_accent: customAccent || null,
        custom_background: customBg || null,
        currency_code: currencyCode,
        currency_locale: currencyLocale,
        notification_email: notificationEmail,
        work_start_time: workStart,
        work_end_time: workEnd,
        slot_interval_minutes: slotInterval,
      });

      if (!res.ok) {
        notify("error", res.error);
        return;
      }

      setSettings(res.settings);
      previewTheme(res.settings);
      notify("success", "¡Identidad de marca y tema visual guardados!");
      router.refresh();
    });
  }

  const mainServices = services.filter((s) => s.category === "main");
  const addonServices = services.filter((s) => s.category === "addon");

  return (
    <div className="min-h-screen flex flex-col">
      <div className="h-1.5 w-full bg-gradient-to-r from-primary via-accent to-accent/70" />
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-accent/20 bg-bg/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <BrandMark
            settings={{
              brand_name: brandName || settings.brand_name,
              brand_tagline: brandTagline || settings.brand_tagline,
              logo_url: logoUrl || settings.logo_url,
            }}
            size="sm"
          />

          <div className="flex items-center gap-2.5">
            <Link
              href="/reservar"
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-muted transition"
            >
              <ExternalLink className="h-3.5 w-3.5 text-accent" />
              <span className="hidden sm:inline">Vista Clienta</span>
            </Link>

            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-muted transition cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {/* Heading + Tab Navigation */}
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">
              Panel Administrativo
            </p>
            <h1 className="mt-1 font-display text-3xl font-semibold text-fg sm:text-4xl">
              Gestión de {settings.brand_name}
            </h1>
            <p className="mt-1 text-xs text-muted-fg">
              Sesión iniciada como {profile.email}
            </p>
          </div>

          <nav className="flex flex-wrap gap-1.5 rounded-2xl border border-accent/25 bg-surface p-1.5 shadow-xs">
            {[
              { id: "agenda", label: "Agenda", icon: Calendar },
              { id: "services", label: "Servicios", icon: Scissors },
              { id: "blocked", label: "Días bloqueados", icon: CalendarOff },
              { id: "branding", label: "Marca y Tema", icon: Palette },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id as AdminTab)}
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
            className={`mt-6 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${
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

        {/* ==================== TAB 1: AGENDA ==================== */}
        {activeTab === "agenda" && (
          <section className="mt-8 space-y-6">
            {/* Date Filter Controls */}
            <div className="flex flex-col gap-4 rounded-3xl border border-border bg-surface p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => shiftDate(-1)}
                  className="rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
                >
                  ← Día anterior
                </button>
                <button
                  type="button"
                  onClick={() => loadAgenda(getLocalTodayISO(), "day")}
                  className={`rounded-xl px-3.5 py-2 text-xs font-medium transition cursor-pointer ${
                    viewMode === "day" && selectedDate === getLocalTodayISO()
                      ? "bg-primary text-primary-fg"
                      : "border border-border bg-bg/50 text-fg hover:bg-surface-muted"
                  }`}
                >
                  Hoy
                </button>
                <button
                  type="button"
                  onClick={() => shiftDate(1)}
                  className="rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
                >
                  Día siguiente →
                </button>
                <button
                  type="button"
                  onClick={() => loadAgenda("ALL_UPCOMING", "upcoming")}
                  className={`rounded-xl px-3.5 py-2 text-xs font-medium transition cursor-pointer ${
                    viewMode === "upcoming"
                      ? "bg-primary text-primary-fg"
                      : "border border-border bg-bg/50 text-fg hover:bg-surface-muted"
                  }`}
                >
                  Todas las próximas
                </button>
              </div>

              <div className="flex items-center gap-2">
                <label className="text-xs text-muted-fg">Ir a fecha:</label>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => loadAgenda(e.target.value, "day")}
                  className="rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs font-medium text-fg focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            {/* Stats Row */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-2xl border border-border bg-surface p-4">
                <p className="text-xs text-muted-fg">Total citas</p>
                <p className="mt-1 font-display text-3xl font-semibold text-fg">
                  {agendaStats.total}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-surface p-4">
                <p className="text-xs text-muted-fg">Pendientes</p>
                <p className="mt-1 font-display text-3xl font-semibold text-amber-700">
                  {agendaStats.pending}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-surface p-4">
                <p className="text-xs text-muted-fg">Confirmadas</p>
                <p className="mt-1 font-display text-3xl font-semibold text-emerald-700">
                  {agendaStats.confirmed}
                </p>
              </div>
              <div className="rounded-2xl border border-accent/35 bg-accent/10 p-4">
                <p className="text-xs font-medium text-accent">Estimado activo</p>
                <p className="mt-1 font-display text-2xl font-semibold text-fg">
                  {formatCurrency(
                    agendaStats.revenue,
                    settings.currency_code,
                    settings.currency_locale
                  )}
                </p>
              </div>
            </div>

            {/* Appointments List */}
            <div>
              <h2 className="mb-3 font-display text-2xl font-semibold text-fg capitalize">
                {viewMode === "upcoming"
                  ? "Próximas citas programadas"
                  : formatDateSpanish(selectedDate)}
              </h2>

              {loadingAgenda ? (
                <div className="flex items-center justify-center gap-2 rounded-3xl border border-border bg-surface py-14 text-sm text-muted-fg">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Cargando agenda...
                </div>
              ) : appointments.length === 0 ? (
                <div className="rounded-3xl border border-border bg-surface p-12 text-center">
                  <Calendar className="mx-auto h-9 w-9 text-muted-fg/60" />
                  <p className="mt-3 text-sm font-medium text-fg">
                    No hay citas registradas para esta vista.
                  </p>
                  <p className="mt-1 text-xs text-muted-fg">
                    Usa el selector de fecha para revisar otros días.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {appointments.map((appt) => (
                    <div
                      key={appt.id}
                      className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-surface p-5 shadow-xs lg:flex-row lg:items-center"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="inline-flex items-center gap-1 rounded-lg bg-surface-muted px-2.5 py-1 text-xs font-semibold text-fg">
                            <Clock className="h-3.5 w-3.5 text-accent" />
                            {formatTime12h(appt.start_time)} –{" "}
                            {formatTime12h(appt.end_time)}
                          </span>
                          {viewMode === "upcoming" && (
                            <span className="text-xs font-medium text-muted-fg capitalize">
                              {formatDateSpanish(appt.appointment_date)}
                            </span>
                          )}
                          <StatusBadge status={appt.status} />
                        </div>

                        <div className="flex flex-wrap items-baseline gap-2">
                          <h3 className="text-base font-semibold text-fg">
                            {appt.client_name}
                          </h3>
                          <span className="text-xs text-muted-fg">
                            {appt.client_email}
                          </span>
                        </div>

                        <p className="text-sm text-fg">
                          <strong>{appt.main_service_name}</strong> ·{" "}
                          {formatDuration(appt.total_duration_minutes)} ·{" "}
                          <span className="font-semibold">
                            {formatCurrency(
                              Number(appt.total_price),
                              settings.currency_code,
                              settings.currency_locale
                            )}
                          </span>
                        </p>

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
                            Nota: “{appt.notes}”
                          </p>
                        )}
                      </div>

                      {/* Status Action Controls */}
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={
                            updatingApptId === appt.id ||
                            appt.status === "confirmed"
                          }
                          onClick={() =>
                            handleStatusChange(appt.id, "confirmed")
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 hover:bg-emerald-100 disabled:opacity-40 transition cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Confirmar
                        </button>

                        <button
                          type="button"
                          disabled={
                            updatingApptId === appt.id ||
                            appt.status === "completed"
                          }
                          onClick={() =>
                            handleStatusChange(appt.id, "completed")
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-900 hover:bg-sky-100 disabled:opacity-40 transition cursor-pointer"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Completar
                        </button>

                        <button
                          type="button"
                          disabled={
                            updatingApptId === appt.id ||
                            appt.status === "cancelled"
                          }
                          onClick={() =>
                            handleStatusChange(appt.id, "cancelled")
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900 hover:bg-rose-100 disabled:opacity-40 transition cursor-pointer"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* ==================== TAB 2: SERVICES CRUD ==================== */}
        {activeTab === "services" && (
          <section className="mt-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-semibold text-fg">
                  Catálogo de Servicios
                </h2>
                <p className="text-xs text-muted-fg">
                  Los cambios se reflejan en tiempo real en el Panel de Reserva.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => openCreateService("main")}
                  className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-xs font-medium text-primary-fg shadow-xs hover:opacity-90 transition cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Nuevo servicio
                </button>
                <button
                  type="button"
                  onClick={() => openCreateService("addon")}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-4 py-2 text-xs font-medium text-fg hover:bg-surface-muted transition cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Nuevo adicional
                </button>
              </div>
            </div>

            {/* Service Form Drawer / Card */}
            {showServiceForm && (
              <form
                onSubmit={handleSaveService}
                className="rounded-3xl border border-accent/60 bg-surface p-6 shadow-md space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-xl font-semibold text-fg">
                    {editingService
                      ? `Editar: ${editingService.name}`
                      : "Crear nuevo servicio"}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowServiceForm(false)}
                    className="rounded-full p-1.5 text-muted-fg hover:bg-surface-muted cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-muted-fg">
                      Nombre del servicio
                    </label>
                    <input
                      type="text"
                      required
                      value={svcName}
                      onChange={(e) => setSvcName(e.target.value)}
                      placeholder="Ej. Manicura Semipermanente"
                      className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-fg">
                      Categoría
                    </label>
                    <select
                      value={svcCategory}
                      onChange={(e) =>
                        setSvcCategory(e.target.value as ServiceCategory)
                      }
                      className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                    >
                      <option value="main">Servicio principal</option>
                      <option value="addon">Adicional / Diseño extra</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-fg">
                      Duración (minutos)
                    </label>
                    <input
                      type="number"
                      min={5}
                      max={480}
                      step={5}
                      required
                      value={svcDuration}
                      onChange={(e) => setSvcDuration(Number(e.target.value))}
                      className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-fg">
                      Precio ({settings.currency_code})
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      required
                      value={svcPrice}
                      onChange={(e) => setSvcPrice(Number(e.target.value))}
                      className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-xs font-medium text-muted-fg">
                      Descripción (opcional)
                    </label>
                    <input
                      type="text"
                      value={svcDescription}
                      onChange={(e) => setSvcDescription(e.target.value)}
                      placeholder="Breve detalle de lo que incluye"
                      className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-6 pt-1">
                  {svcCategory === "addon" && (
                    <label className="inline-flex items-center gap-2 text-xs text-fg cursor-pointer">
                      <input
                        type="checkbox"
                        checked={svcAllowQty}
                        onChange={(e) => setSvcAllowQty(e.target.checked)}
                        className="rounded border-border"
                      />
                      Permitir seleccionar cantidad (ej. por cada uña)
                    </label>
                  )}

                  <label className="inline-flex items-center gap-2 text-xs text-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={svcActive}
                      onChange={(e) => setSvcActive(e.target.checked)}
                      className="rounded border-border"
                    />
                    Visible en el catálogo de clientas
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowServiceForm(false)}
                    className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2 text-xs font-medium text-primary-fg hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {editingService ? "Guardar cambios" : "Crear servicio"}
                  </button>
                </div>
              </form>
            )}

            {/* Main Services Table */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">
                Servicios Principales ({mainServices.length})
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {mainServices.map((service) => (
                  <div
                    key={service.id}
                    className={`flex items-start justify-between gap-3 rounded-2xl border border-border bg-surface p-4 ${
                      !service.is_active ? "opacity-60" : ""
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-sm text-fg">
                          {service.name}
                        </p>
                        {!service.is_active && (
                          <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] text-muted-fg">
                            Oculto
                          </span>
                        )}
                      </div>
                      {service.description && (
                        <p className="text-xs text-muted-fg">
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
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditService(service)}
                        title="Editar"
                        className="rounded-lg p-2 text-muted-fg hover:bg-surface-muted hover:text-fg cursor-pointer"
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
                ))}
              </div>
            </div>

            {/* Add-ons Table */}
            <div className="space-y-3 pt-2">
              <h3 className="text-xs font-semibold uppercase tracking-[0.18em] text-accent">
                Adicionales y Diseños Extra ({addonServices.length})
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {addonServices.map((service) => (
                  <div
                    key={service.id}
                    className={`flex items-start justify-between gap-3 rounded-2xl border border-border bg-surface p-4 ${
                      !service.is_active ? "opacity-60" : ""
                    }`}
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="font-semibold text-sm text-fg">
                          {service.name}
                        </p>
                        {service.allow_quantity && (
                          <span className="rounded-full border border-border bg-bg px-2 py-0.5 text-[10px] text-muted-fg">
                            Por cantidad
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-medium text-fg">
                        +{formatDuration(service.duration_minutes)} ·{" "}
                        {formatCurrency(
                          Number(service.price),
                          settings.currency_code,
                          settings.currency_locale
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditService(service)}
                        title="Editar"
                        className="rounded-lg p-2 text-muted-fg hover:bg-surface-muted hover:text-fg cursor-pointer"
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
                ))}
              </div>
            </div>
          </section>
        )}

        {/* ==================== TAB 3: BLOCKED DATES ==================== */}
        {activeTab === "blocked" && (
          <section className="mt-8 grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleAddBlockedDates}
              className="rounded-3xl border border-border bg-surface p-6 shadow-xs space-y-4 lg:col-span-5 self-start"
            >
              <div>
                <h2 className="font-display text-2xl font-semibold text-fg">
                  Bloquear días sin servicio
                </h2>
                <p className="mt-1 text-xs text-muted-fg">
                  Bloquea un día puntual o un rango de vacaciones. Las clientas
                  verán esas fechas como no disponibles.
                </p>
              </div>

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
                      if (blockEnd < e.target.value) setBlockEnd(e.target.value);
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

              <div>
                <label className="mb-1 block text-xs font-medium text-muted-fg">
                  Motivo visible para clientas
                </label>
                <input
                  type="text"
                  required
                  value={blockReason}
                  onChange={(e) => setBlockReason(e.target.value)}
                  placeholder="Ej. Vacaciones, Festivo, Capacitación..."
                  className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                />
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
                Bloquear fecha(s)
              </button>
            </form>

            <div className="rounded-3xl border border-border bg-surface p-6 shadow-xs lg:col-span-7">
              <h3 className="font-display text-2xl font-semibold text-fg">
                Fechas bloqueadas ({blockedDates.length})
              </h3>
              {blockedDates.length === 0 ? (
                <p className="mt-4 text-sm text-muted-fg">
                  No tienes días bloqueados actualmente. Todos los días están
                  habilitados en el horario laboral.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-border/70">
                  {blockedDates.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-3 py-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-fg capitalize">
                          {formatDateSpanish(item.blocked_date)}
                        </p>
                        <p className="text-xs text-muted-fg">
                          {item.blocked_date} · {item.reason}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveBlockedDate(item.id)}
                        className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs font-medium text-fg hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 transition cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Desbloquear
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {/* ==================== TAB 4: BRANDING & VISUAL THEME ==================== */}
        {activeTab === "branding" && (
          <form onSubmit={handleSaveBranding} className="mt-8 space-y-6">
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Brand Identity & Logo */}
              <div className="rounded-3xl border border-border bg-surface p-6 shadow-xs space-y-5 lg:col-span-6">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-fg">
                    Identidad y Logo
                  </h2>
                  <p className="mt-1 text-xs text-muted-fg">
                    Cambia el nombre, subtítulo o sube un nuevo logo cuando
                    quieras.
                  </p>
                </div>

                {/* Logo Upload Preview */}
                <div className="flex flex-wrap items-center gap-4">
                  <div className="h-20 w-20 overflow-hidden rounded-2xl border border-border bg-surface-muted shadow-xs">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={logoUrl || "/amelia-logo.jpg"}
                      alt="Vista previa del logo"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      <label className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-medium text-primary-fg hover:opacity-90 cursor-pointer">
                        {uploadingLogo ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Upload className="h-3.5 w-3.5" />
                        )}
                        Subir nuevo logo
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/svg+xml"
                          onChange={handleLogoUpload}
                          className="hidden"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setLogoUrl("/amelia-logo.jpg")}
                        className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Logo AMELIA
                      </button>
                    </div>
                    <p className="text-[11px] text-muted-fg">
                      PNG, JPG, WebP o SVG · Máximo 5 MB
                    </p>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-fg">
                    Nombre de la marca
                  </label>
                  <input
                    type="text"
                    required
                    value={brandName}
                    onChange={(e) => setBrandName(e.target.value)}
                    className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-fg">
                    Slogan / Subtítulo
                  </label>
                  <input
                    type="text"
                    value={brandTagline}
                    onChange={(e) => setBrandTagline(e.target.value)}
                    className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-fg">
                      Moneda de precios
                    </label>
                    <select
                      value={currencyCode}
                      onChange={(e) => {
                        const chosen = CURRENCY_OPTIONS.find(
                          (c) => c.code === e.target.value
                        );
                        setCurrencyCode(e.target.value);
                        if (chosen) setCurrencyLocale(chosen.locale);
                      }}
                      className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                    >
                      {CURRENCY_OPTIONS.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-fg">
                      Correo de alertas de citas
                    </label>
                    <input
                      type="email"
                      required
                      value={notificationEmail}
                      onChange={(e) => setNotificationEmail(e.target.value)}
                      className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-fg">
                      Inicio jornada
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
                      Fin jornada
                    </label>
                    <input
                      type="time"
                      value={workEnd}
                      onChange={(e) => setWorkEnd(e.target.value)}
                      className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-muted-fg">
                      Intervalo bloques
                    </label>
                    <select
                      value={slotInterval}
                      onChange={(e) => setSlotInterval(Number(e.target.value))}
                      className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
                    >
                      <option value={15}>Cada 15 min</option>
                      <option value={30}>Cada 30 min</option>
                      <option value={60}>Cada 60 min</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Visual Theme Selector */}
              <div className="rounded-3xl border border-border bg-surface p-6 shadow-xs space-y-5 lg:col-span-6">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-fg">
                    Tema Visual
                  </h2>
                  <p className="mt-1 text-xs text-muted-fg">
                    Haz clic en cualquier paleta para ver la vista previa en vivo
                    en toda la página.
                  </p>
                </div>

                <div className="grid gap-2.5">
                  {Object.values(THEME_PRESETS).map((preset) => {
                    const selected = themePreset === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setThemePreset(preset.id);
                          setCustomPrimary("");
                          setCustomAccent("");
                          setCustomBg("");
                          previewTheme({
                            theme_preset: preset.id,
                            custom_primary: null,
                            custom_accent: null,
                            custom_background: null,
                          });
                        }}
                        className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                          selected
                            ? "border-primary bg-surface-muted/80 ring-2 ring-primary/15"
                            : "border-border bg-bg/30 hover:bg-surface-muted/40"
                        }`}
                      >
                        <div>
                          <p className="text-sm font-semibold text-fg">
                            {preset.name}
                          </p>
                          <p className="text-xs text-muted-fg">
                            {preset.description}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {preset.swatches.map((hex) => (
                            <span
                              key={hex}
                              className="h-6 w-6 rounded-full border border-black/15 shadow-2xs"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Color Overrides */}
                <div className="rounded-2xl border border-border bg-bg/40 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-fg">
                      Colores personalizados (opcional)
                    </p>
                    {(customPrimary || customAccent || customBg) && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomPrimary("");
                          setCustomAccent("");
                          setCustomBg("");
                          previewTheme({
                            theme_preset: themePreset,
                            custom_primary: null,
                            custom_accent: null,
                            custom_background: null,
                          });
                        }}
                        className="text-xs underline text-muted-fg hover:text-fg cursor-pointer"
                      >
                        Restablecer paleta
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-3">
                    <label className="space-y-1 text-xs text-muted-fg">
                      <span>Fondo</span>
                      <input
                        type="color"
                        value={customBg || THEME_PRESETS[themePreset].bg}
                        onChange={(e) => {
                          setCustomBg(e.target.value);
                          previewTheme({ custom_background: e.target.value });
                        }}
                        className="h-9 w-full cursor-pointer rounded-lg border border-border bg-surface p-1"
                      />
                    </label>
                    <label className="space-y-1 text-xs text-muted-fg">
                      <span>Botón principal</span>
                      <input
                        type="color"
                        value={
                          customPrimary || THEME_PRESETS[themePreset].primary
                        }
                        onChange={(e) => {
                          setCustomPrimary(e.target.value);
                          previewTheme({ custom_primary: e.target.value });
                        }}
                        className="h-9 w-full cursor-pointer rounded-lg border border-border bg-surface p-1"
                      />
                    </label>
                    <label className="space-y-1 text-xs text-muted-fg">
                      <span>Color acento</span>
                      <input
                        type="color"
                        value={customAccent || THEME_PRESETS[themePreset].accent}
                        onChange={(e) => {
                          setCustomAccent(e.target.value);
                          previewTheme({ custom_accent: e.target.value });
                        }}
                        className="h-9 w-full cursor-pointer rounded-lg border border-border bg-surface p-1"
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-4">
              <p className="text-xs text-muted-fg">
                ¿Quieres cambiar la URL en el futuro? En Vercel puedes renombrar
                el subdominio <code className="font-mono">.vercel.app</code>{" "}
                gratis o conectar tu propio dominio (ej.{" "}
                <code className="font-mono">amelianails.com</code>) sin tocar el
                código.
              </p>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-medium text-primary-fg shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-4 w-4" />
                )}
                Guardar marca y tema
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
