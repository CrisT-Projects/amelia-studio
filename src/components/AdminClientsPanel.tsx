"use client";

import { useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  Award,
  BellRing,
  Cake,
  Calendar,
  CheckCircle2,
  Edit3,
  Loader2,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { formatCurrency } from "@/lib/themes";
import { formatDateSpanish } from "@/lib/availability";
import {
  adminCreateClientAction,
  adminDeleteClientAction,
  adminUpdateClientProfileAction,
} from "@/app/admin/actions";
import {
  CollapsibleSection,
  ExpandCollapseAllButton,
} from "@/components/CollapsibleSection";
import type { ClientDirectoryEntry, SiteSettings } from "@/lib/types";

interface AdminClientsPanelProps {
  clients: ClientDirectoryEntry[];
  loading: boolean;
  settings: SiteSettings;
  onRefresh: () => void;
  onBookForClient: (client: ClientDirectoryEntry) => void;
  onNotify?: (type: "success" | "error", message: string) => void;
}

const MONTHS_ES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

function formatBirthdayDisplay(isoDate: string | null): string | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const monthName = MONTHS_ES[m - 1] ?? "";
  return `${d} de ${monthName} (${y})`;
}

function formatRegistrationDate(isoTimestamp: string): string {
  try {
    return new Intl.DateTimeFormat("es-CO", {
      timeZone: "America/Bogota",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(isoTimestamp));
  } catch {
    return isoTimestamp.slice(0, 10);
  }
}

export function AdminClientsPanel({
  clients,
  loading,
  settings,
  onRefresh,
  onBookForClient,
  onNotify,
}: AdminClientsPanelProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<
    "all" | "birthday_month" | "has_birthday" | "push_enabled" | "with_appts"
  >("all");
  const [sortBy, setSortBy] = useState<
    "recent" | "name" | "appointments" | "spent"
  >("recent");

  // Collapsible sections for clean view + "Desplegar todo"
  const [openOverview, setOpenOverview] = useState(false);
  const [openClientsList, setOpenClientsList] = useState(true);

  const allExpanded = openOverview && openClientsList;
  function handleToggleAll() {
    const next = !allExpanded;
    setOpenOverview(next);
    setOpenClientsList(next);
  }

  // Create / Edit Client Modal State
  const [createOpen, setCreateOpen] = useState(false);
  const [editingClient, setEditingClient] =
    useState<ClientDirectoryEntry | null>(null);
  const [formName, setFormName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formBirthDate, setFormBirthDate] = useState("");
  const [formNotes, setFormNotes] = useState("");
  const [formStampAdj, setFormStampAdj] = useState<number>(0);
  const [modalError, setModalError] = useState<string | null>(null);
  const [deletingClient, setDeletingClient] =
    useState<ClientDirectoryEntry | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const currentMonth = new Date().getMonth() + 1;

  function openCreateModal() {
    setEditingClient(null);
    setFormName("");
    setFormEmail("");
    setFormPhone("");
    setFormBirthDate("");
    setFormNotes("");
    setFormStampAdj(0);
    setModalError(null);
    setCreateOpen(true);
  }

  function openEditModal(client: ClientDirectoryEntry) {
    setCreateOpen(false);
    setEditingClient(client);
    setFormName(client.full_name || "");
    setFormEmail(client.email || "");
    setFormPhone(client.phone || "");
    setFormBirthDate(client.birth_date || "");
    setFormNotes(client.notes || "");
    setFormStampAdj(client.manualStampAdjustment ?? 0);
    setModalError(null);
  }

  function closeModals() {
    setCreateOpen(false);
    setEditingClient(null);
    setModalError(null);
  }

  function handleSaveClient(e: React.FormEvent) {
    e.preventDefault();
    setModalError(null);

    startTransition(async () => {
      if (editingClient) {
        const res = await adminUpdateClientProfileAction({
          id: editingClient.id,
          isManual: editingClient.isManual,
          full_name: formName,
          email: formEmail,
          phone: formPhone,
          birth_date: formBirthDate || null,
          manual_stamp_adjustment: formStampAdj,
          notes: formNotes,
        });

        if (!res.ok) {
          setModalError(res.error);
          return;
        }
        onNotify?.("success", `Perfil de ${formName.trim()} actualizado.`);
        closeModals();
        onRefresh();
        return;
      }

      const res = await adminCreateClientAction({
        full_name: formName,
        email: formEmail,
        phone: formPhone,
        birth_date: formBirthDate || null,
        notes: formNotes,
      });

      if (!res.ok) {
        setModalError(res.error);
        return;
      }
      onNotify?.(
        "success",
        `Clienta "${formName.trim()}" añadida al directorio.`
      );
      closeModals();
      onRefresh();
    });
  }

  function handleConfirmDeleteClient() {
    if (!deletingClient) return;
    setDeleteError(null);
    const target = deletingClient;

    startTransition(async () => {
      const res = await adminDeleteClientAction({
        id: target.id,
        isManual: target.isManual,
      });

      if (!res.ok) {
        setDeleteError(res.error);
        return;
      }

      setDeletingClient(null);
      setDeleteError(null);
      onNotify?.(
        "success",
        `Clienta "${target.full_name}" eliminada del directorio.`
      );
      onRefresh();
    });
  }

  const stats = useMemo(() => {
    let birthdayMonth = 0;
    let withBirthday = 0;
    let pushEnabled = 0;
    for (const c of clients) {
      if (c.birth_date) {
        withBirthday += 1;
        const m = Number(c.birth_date.split("-")[1]);
        if (m === currentMonth) birthdayMonth += 1;
      }
      if (c.hasPushEnabled) pushEnabled += 1;
    }
    return {
      total: clients.length,
      birthdayMonth,
      withBirthday,
      pushEnabled,
    };
  }, [clients, currentMonth]);

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = clients.filter((c) => {
      if (q) {
        const hay = `${c.full_name} ${c.email} ${c.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filter === "birthday_month") {
        if (!c.birth_date) return false;
        return Number(c.birth_date.split("-")[1]) === currentMonth;
      }
      if (filter === "has_birthday") return Boolean(c.birth_date);
      if (filter === "push_enabled") return c.hasPushEnabled;
      if (filter === "with_appts") return c.totalAppointments > 0;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.full_name.localeCompare(b.full_name);
      if (sortBy === "appointments")
        return b.totalAppointments - a.totalAppointments;
      if (sortBy === "spent")
        return b.totalSpentCompleted - a.totalSpentCompleted;
      return b.created_at.localeCompare(a.created_at);
    });
  }, [clients, search, filter, sortBy, currentMonth]);

  if (loading) {
    return (
      <div className="mt-8 flex items-center justify-center gap-2 rounded-3xl border border-border bg-surface py-16 text-sm text-muted-fg">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando directorio de clientas...
      </div>
    );
  }

  return (
    <section className="mt-6 space-y-4 sm:mt-8 min-w-0 max-w-full">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-fg">
            Directorio de Clientas
          </h2>
          <p className="mt-0.5 text-xs text-muted-fg">
            Añade clientas, edita perfiles y sellos, consulta cumpleaños o
            agenda una cita con el botón +.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ExpandCollapseAllButton
            allExpanded={allExpanded}
            onToggle={handleToggleAll}
          />
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 transition cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" />
            Nueva clienta
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-muted transition cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5 text-accent" />
            Actualizar
          </button>
        </div>
      </div>

      {/* Section 1: KPI Strip + Search & Filters */}
      <CollapsibleSection
        title="Resumen, búsqueda y filtros"
        subtitle={`${stats.total} clientas · ${stats.birthdayMonth} cumple este mes · ${stats.pushEnabled} con push`}
        icon={<Search className="h-4 w-4" />}
        open={openOverview}
        onToggle={() => setOpenOverview((v) => !v)}
        bodyClassName="space-y-4"
      >
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`min-w-0 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
              filter === "all"
                ? "border-accent bg-accent/10 ring-2 ring-accent/20"
                : "border-border bg-bg/40 hover:border-accent/45"
            }`}
          >
            <p className="text-[11px] font-medium text-muted-fg truncate">
              Total clientas
            </p>
            <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-fg">
              {stats.total}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter("birthday_month")}
            className={`min-w-0 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
              filter === "birthday_month"
                ? "border-accent bg-accent/15 ring-2 ring-accent/25"
                : "border-border bg-bg/40 hover:border-accent/45"
            }`}
          >
            <p className="text-[11px] font-medium text-accent truncate">
              Cumpleaños este mes
            </p>
            <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-accent">
              {stats.birthdayMonth}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter("has_birthday")}
            className={`min-w-0 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
              filter === "has_birthday"
                ? "border-accent bg-accent/10 ring-2 ring-accent/20"
                : "border-border bg-bg/40 hover:border-accent/45"
            }`}
          >
            <p className="text-[11px] font-medium text-muted-fg truncate">
              Con cumpleaños
            </p>
            <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-fg">
              {stats.withBirthday}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter("push_enabled")}
            className={`min-w-0 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
              filter === "push_enabled"
                ? "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/25"
                : "border-border bg-bg/40 hover:border-emerald-500"
            }`}
          >
            <p className="text-[11px] font-medium text-emerald-800 truncate">
              Con alertas push
            </p>
            <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-emerald-700">
              {stats.pushEnabled}
            </p>
          </button>
        </div>

        {/* Search & Sort Controls */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nombre, correo o teléfono..."
              className="w-full rounded-xl border border-border bg-bg/50 py-2 pl-9 pr-3 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as typeof filter)}
              className="w-full sm:w-auto rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs font-medium text-fg focus:border-accent focus:outline-none"
            >
              <option value="all">Todas ({stats.total})</option>
              <option value="birthday_month">
                Cumpleaños este mes ({stats.birthdayMonth})
              </option>
              <option value="has_birthday">
                Con cumpleaños ({stats.withBirthday})
              </option>
              <option value="push_enabled">
                Con alertas push ({stats.pushEnabled})
              </option>
              <option value="with_appts">Con citas registradas</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="w-full sm:w-auto rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs font-medium text-fg focus:border-accent focus:outline-none"
            >
              <option value="recent">Registro más reciente</option>
              <option value="name">Nombre (A–Z)</option>
              <option value="appointments">Más citas</option>
              <option value="spent">Mayor consumo completado</option>
            </select>
          </div>
        </div>
      </CollapsibleSection>

      {/* Section 2: Clients List */}
      <CollapsibleSection
        title={`Listado de clientas (${filteredClients.length})`}
        subtitle="Toca el lápiz para editar perfil y sellos, o el botón + para agendarle una cita."
        icon={<Users className="h-4 w-4" />}
        open={openClientsList}
        onToggle={() => setOpenClientsList((v) => !v)}
      >
        {filteredClients.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-bg/30 p-8 text-center">
            <Users className="mx-auto h-8 w-8 text-muted-fg/60" />
            <p className="mt-3 text-sm font-medium text-fg">
              No se encontraron clientas con este filtro.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 min-w-0">
          {filteredClients.map((client) => {
            const isBirthdayThisMonth =
              Boolean(client.birth_date) &&
              Number(client.birth_date!.split("-")[1]) === currentMonth;
            const bdayLabel = formatBirthdayDisplay(client.birth_date);

            return (
              <div
                key={client.id}
                className="relative flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5 shadow-xs transition hover:border-accent/45"
              >
                <div className="space-y-2.5 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display text-xl font-semibold text-fg leading-snug break-words">
                        {client.full_name}
                      </h3>
                      <p className="text-[11px] text-muted-fg">
                        {client.isManual ? "Añadida manualmente" : "Registrada"}{" "}
                        el {formatRegistrationDate(client.created_at)}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {client.isManual && (
                          <span className="inline-flex items-center rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-muted-fg">
                            Manual
                          </span>
                        )}
                        {typeof client.currentStamps === "number" &&
                          typeof client.stampsRequired === "number" && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-accent/35 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent">
                              <Award className="h-3 w-3" />
                              {client.currentStamps}/{client.stampsRequired}{" "}
                              sellos
                            </span>
                          )}
                        {isBirthdayThisMonth && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/15 px-2.5 py-0.5 text-[10px] font-semibold text-accent">
                            <Sparkles className="h-3 w-3" />
                            Cumple este mes
                          </span>
                        )}
                        {client.hasPushEnabled && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-600/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                            <BellRing className="h-3 w-3" />
                            Push
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Top-right Quick Actions: Edit Profile Pencil + Delete Trash + Quick Book (+) */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(client)}
                        title={`Editar perfil de ${client.full_name}`}
                        aria-label={`Editar perfil de ${client.full_name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-bg/70 text-muted-fg transition hover:border-accent hover:bg-accent/10 hover:text-accent cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setDeletingClient(client);
                        }}
                        title={`Eliminar a ${client.full_name}`}
                        aria-label={`Eliminar a ${client.full_name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-bg/70 text-muted-fg transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onBookForClient(client)}
                        title={`Agendar cita para ${client.full_name}`}
                        aria-label={`Agendar cita para ${client.full_name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-accent-fg shadow-xs transition hover:opacity-90 active:scale-95 cursor-pointer"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Contact & Birthday Info */}
                  <div className="space-y-1.5 text-xs text-fg">
                    {client.email ? (
                      <a
                        href={`mailto:${client.email}`}
                        className="flex items-center gap-2 text-muted-fg hover:text-accent transition min-w-0"
                      >
                        <Mail className="h-3.5 w-3.5 shrink-0 text-accent" />
                        <span className="truncate">{client.email}</span>
                      </a>
                    ) : (
                      <div className="flex items-center gap-2 text-muted-fg italic opacity-75">
                        <Mail className="h-3.5 w-3.5 shrink-0 text-accent" />
                        <span>Sin correo</span>
                      </div>
                    )}

                    <div className="flex items-center gap-2 text-muted-fg">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-accent" />
                      {client.phone ? (
                        <a
                          href={`tel:${client.phone}`}
                          className="hover:text-accent transition"
                        >
                          {client.phone}
                        </a>
                      ) : (
                        <span className="italic opacity-75">Sin teléfono</span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-muted-fg">
                      <Cake className="h-3.5 w-3.5 shrink-0 text-accent" />
                      {bdayLabel ? (
                        <span className="font-medium text-fg">{bdayLabel}</span>
                      ) : (
                        <span className="italic opacity-75">
                          Cumpleaños aún no registrado
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Appointment History Footer */}
                <div className="grid grid-cols-3 gap-2 border-t border-border/60 pt-3 text-center">
                  <div className="rounded-xl bg-bg/50 px-2 py-1.5">
                    <p className="text-[10px] text-muted-fg">Citas</p>
                    <p className="text-xs font-semibold text-fg">
                      {client.totalAppointments}
                      {client.upcomingAppointments > 0 && (
                        <span className="ml-1 text-[10px] font-normal text-accent">
                          ({client.upcomingAppointments} próx.)
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl bg-bg/50 px-2 py-1.5">
                    <p className="text-[10px] text-muted-fg">Completadas</p>
                    <p className="text-xs font-semibold text-blue-700">
                      {client.completedAppointments}
                    </p>
                  </div>
                  <div className="rounded-xl bg-bg/50 px-2 py-1.5">
                    <p className="text-[10px] text-muted-fg">Total</p>
                    <p className="text-xs font-semibold text-fg truncate">
                      {formatCurrency(
                        client.totalSpentCompleted,
                        settings.currency_code,
                        settings.currency_locale
                      )}
                    </p>
                  </div>
                </div>

                {client.lastAppointmentDate && (
                  <p className="flex items-center gap-1.5 text-[11px] text-muted-fg">
                    <Calendar className="h-3 w-3 text-accent shrink-0" />
                    Última cita:{" "}
                    <span className="capitalize">
                      {formatDateSpanish(client.lastAppointmentDate)}
                    </span>
                  </p>
                )}
              </div>
            );
          })}
          </div>
        )}
      </CollapsibleSection>

      {/* Create / Edit Client Modal */}
      {(createOpen || editingClient) && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
          onClick={closeModals}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-accent/35 bg-surface p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                  Directorio de Clientas
                </p>
                <h3 className="font-display text-2xl font-semibold text-fg">
                  {editingClient ? "Editar perfil de clienta" : "Añadir nueva clienta"}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeModals}
                className="rounded-full p-2 text-muted-fg hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                {modalError}
              </div>
            )}

            <form onSubmit={handleSaveClient} className="space-y-3">
              <label className="block space-y-1 text-xs">
                <span className="font-medium text-muted-fg">
                  Nombre completo *
                </span>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="Ej. María Fernanda Gómez"
                  className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-medium text-muted-fg">
                  Correo electrónico{" "}
                  {editingClient && !editingClient.isManual
                    ? "(cuenta registrada · solo lectura)"
                    : "(recomendado para notificaciones)"}
                </span>
                <input
                  type="email"
                  readOnly={Boolean(editingClient && !editingClient.isManual)}
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="clienta@correo.com"
                  className={`w-full rounded-xl border border-border px-3 py-2 text-sm focus:outline-none ${
                    editingClient && !editingClient.isManual
                      ? "bg-surface-muted/70 text-muted-fg cursor-not-allowed"
                      : "bg-bg/50 text-fg focus:border-accent"
                  }`}
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-muted-fg">Teléfono</span>
                  <input
                    type="tel"
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="Ej. 300 123 4567"
                    className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-muted-fg">
                    Fecha de cumpleaños
                  </span>
                  <input
                    type="date"
                    value={formBirthDate}
                    onChange={(e) => setFormBirthDate(e.target.value)}
                    className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </label>
              </div>

              {editingClient && (
                <div className="rounded-2xl border border-border bg-bg/40 p-3 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-fg">
                      Ajuste manual de sellos
                    </p>
                    <p className="text-[11px] text-muted-fg">
                      Suma o resta sellos extra por visitas previas.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setFormStampAdj((v) => Math.max(-20, v - 1))}
                      className="h-7 w-7 rounded-full border border-border bg-surface text-xs font-bold cursor-pointer"
                    >
                      −
                    </button>
                    <span className="w-8 text-center text-sm font-bold text-accent">
                      {formStampAdj >= 0 ? `+${formStampAdj}` : formStampAdj}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFormStampAdj((v) => Math.min(50, v + 1))}
                      className="h-7 w-7 rounded-full bg-accent text-accent-fg text-xs font-bold cursor-pointer"
                    >
                      +
                    </button>
                  </div>
                </div>
              )}

              {(!editingClient || editingClient.isManual) && (
                <label className="block space-y-1 text-xs">
                  <span className="font-medium text-muted-fg">
                    Notas internas (opcional)
                  </span>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Preferencias de color, alergias, etc."
                    className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModals}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  {editingClient ? "Guardar cambios" : "Añadir clienta"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Client Confirmation Modal */}
      {deletingClient && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
          onClick={() => {
            if (!isPending) {
              setDeletingClient(null);
              setDeleteError(null);
            }
          }}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-rose-300/80 bg-surface p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-rose-700">
                    Confirmar eliminación
                  </p>
                  <h3 className="font-display text-2xl font-semibold text-fg leading-tight">
                    ¿Eliminar clienta?
                  </h3>
                </div>
              </div>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setDeletingClient(null);
                  setDeleteError(null);
                }}
                className="rounded-full p-2 text-muted-fg hover:bg-surface-muted cursor-pointer disabled:opacity-40"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-border bg-bg/50 p-3.5 space-y-1 text-xs">
              <p className="text-sm font-semibold text-fg break-words">
                {deletingClient.full_name}
              </p>
              {deletingClient.email && (
                <p className="text-muted-fg break-all">
                  {deletingClient.email}
                </p>
              )}
              {deletingClient.phone && (
                <p className="text-muted-fg">{deletingClient.phone}</p>
              )}
              <p className="pt-1 text-[11px] text-muted-fg">
                Tipo:{" "}
                <strong className="text-fg">
                  {deletingClient.isManual
                    ? "Clienta añadida manualmente"
                    : "Clienta registrada"}
                </strong>
              </p>
            </div>

            {!deletingClient.isManual && deletingClient.totalAppointments > 0 ? (
              <div className="rounded-2xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-950 leading-relaxed">
                <strong>Atención:</strong> Esta clienta tiene{" "}
                <strong>
                  {deletingClient.totalAppointments}{" "}
                  {deletingClient.totalAppointments === 1 ? "cita" : "citas"}
                </strong>{" "}
                registradas
                {deletingClient.upcomingAppointments > 0
                  ? ` (${deletingClient.upcomingAppointments} próxima${
                      deletingClient.upcomingAppointments === 1 ? "" : "s"
                    })`
                  : ""}
                . Si confirmas, también se eliminarán sus citas asociadas y sus
                sellos de fidelidad. Esta acción no se puede deshacer.
              </div>
            ) : (
              <p className="text-xs text-muted-fg leading-relaxed">
                ¿Realmente deseas eliminar a{" "}
                <strong className="text-fg">{deletingClient.full_name}</strong>{" "}
                del directorio? Esta acción no se puede deshacer.
              </p>
            )}

            {deleteError && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
                {deleteError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  setDeletingClient(null);
                  setDeleteError(null);
                }}
                className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer disabled:opacity-40"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirmDeleteClient}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Sí, eliminar clienta
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
