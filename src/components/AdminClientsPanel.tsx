"use client";

import { useMemo, useState } from "react";
import {
  BellRing,
  Cake,
  Calendar,
  Loader2,
  Mail,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { formatCurrency } from "@/lib/themes";
import { formatDateSpanish } from "@/lib/availability";
import type { ClientDirectoryEntry, SiteSettings } from "@/lib/types";

interface AdminClientsPanelProps {
  clients: ClientDirectoryEntry[];
  loading: boolean;
  settings: SiteSettings;
  onRefresh: () => void;
  onBookForClient: (client: ClientDirectoryEntry) => void;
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
}: AdminClientsPanelProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<
    "all" | "birthday_month" | "has_birthday" | "push_enabled" | "with_appts"
  >("all");
  const [sortBy, setSortBy] = useState<
    "recent" | "name" | "appointments" | "spent"
  >("recent");

  const currentMonth = new Date().getMonth() + 1;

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
    <section className="mt-6 space-y-5 sm:mt-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-fg">
            Directorio de Clientas
          </h2>
          <p className="mt-0.5 text-xs text-muted-fg">
            Consulta datos de registro, fechas de cumpleaños, historial de citas
            y estado de alertas push.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-muted transition cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5 text-accent" />
          Actualizar
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <button
          type="button"
          onClick={() => setFilter("all")}
          className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
            filter === "all"
              ? "border-accent bg-accent/10 ring-2 ring-accent/20"
              : "border-border bg-surface hover:border-accent/45"
          }`}
        >
          <p className="text-[11px] font-medium text-muted-fg">
            Total clientas
          </p>
          <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-fg">
            {stats.total}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter("birthday_month")}
          className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
            filter === "birthday_month"
              ? "border-accent bg-accent/15 ring-2 ring-accent/25"
              : "border-border bg-surface hover:border-accent/45"
          }`}
        >
          <p className="text-[11px] font-medium text-accent">
            Cumpleaños este mes
          </p>
          <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-accent">
            {stats.birthdayMonth}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter("has_birthday")}
          className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
            filter === "has_birthday"
              ? "border-accent bg-accent/10 ring-2 ring-accent/20"
              : "border-border bg-surface hover:border-accent/45"
          }`}
        >
          <p className="text-[11px] font-medium text-muted-fg">
            Con cumpleaños guardado
          </p>
          <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-fg">
            {stats.withBirthday}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter("push_enabled")}
          className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
            filter === "push_enabled"
              ? "border-emerald-600 bg-emerald-50 ring-2 ring-emerald-500/25"
              : "border-border bg-surface hover:border-emerald-500"
          }`}
        >
          <p className="text-[11px] font-medium text-emerald-800">
            Con alertas push
          </p>
          <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-emerald-700">
            {stats.pushEnabled}
          </p>
        </button>
      </div>

      {/* Search & Sort Controls */}
      <div className="flex flex-col gap-3 rounded-3xl border border-border bg-surface p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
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
            onChange={(e) =>
              setFilter(e.target.value as typeof filter)
            }
            className="rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs font-medium text-fg focus:border-accent focus:outline-none"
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
            className="rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs font-medium text-fg focus:border-accent focus:outline-none"
          >
            <option value="recent">Registro más reciente</option>
            <option value="name">Nombre (A–Z)</option>
            <option value="appointments">Más citas</option>
            <option value="spent">Mayor consumo completado</option>
          </select>
        </div>
      </div>

      {/* Clients List */}
      {filteredClients.length === 0 ? (
        <div className="rounded-3xl border border-border bg-surface p-10 text-center">
          <Users className="mx-auto h-8 w-8 text-muted-fg/60" />
          <p className="mt-3 text-sm font-medium text-fg">
            No se encontraron clientas con este filtro.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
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
                        Registrada el {formatRegistrationDate(client.created_at)}
                      </p>
                      {(isBirthdayThisMonth || client.hasPushEnabled) && (
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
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
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onBookForClient(client)}
                      title={`Agendar cita para ${client.full_name}`}
                      aria-label={`Agendar cita para ${client.full_name}`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg shadow-xs transition hover:opacity-90 active:scale-95 cursor-pointer"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Contact & Birthday Info */}
                  <div className="space-y-1.5 text-xs text-fg">
                    {client.email && (
                      <a
                        href={`mailto:${client.email}`}
                        className="flex items-center gap-2 text-muted-fg hover:text-accent transition min-w-0"
                      >
                        <Mail className="h-3.5 w-3.5 shrink-0 text-accent" />
                        <span className="truncate">{client.email}</span>
                      </a>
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
    </section>
  );
}
