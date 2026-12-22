"use client";

import { useMemo, useState } from "react";
import {
  Ban,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Filter,
  Loader2,
  RefreshCw,
  Trash2,
  X,
  XCircle,
} from "lucide-react";
import {
  formatDateSpanish,
  formatTime12h,
  getLocalTodayISO,
  isWorkingDay,
  timeToMinutes,
} from "@/lib/availability";
import { formatCurrency, formatDuration } from "@/lib/themes";
import { StatusBadge } from "@/components/StatusBadge";
import { AddToCalendarButton } from "@/components/AddToCalendarButton";
import type {
  Appointment,
  AppointmentStatus,
  BlockedDate,
  SiteSettings,
} from "@/lib/types";

export type CalendarGranularity = "day" | "week" | "month";

interface AdminAgendaCalendarProps {
  granularity: CalendarGranularity;
  onGranularityChange: (g: CalendarGranularity) => void;
  anchorDate: string; // YYYY-MM-DD
  onNavigate: (nextDate: string) => void;
  appointments: Appointment[];
  blockedDates: BlockedDate[];
  settings: SiteSettings;
  loading: boolean;
  selectedAppointment: Appointment | null;
  onSelectAppointment: (appt: Appointment | null) => void;
  updatingApptId: string | null;
  onStatusChange: (appointmentId: string, status: AppointmentStatus) => void;
  onReschedule: (appt: Appointment) => void;
  onEditAppointment?: (appt: Appointment) => void;
  onDeleteCancelled?: (appointmentId: string) => void;
  onOpenDayList?: (isoDate: string) => void;
}

const ALL_STATUSES: AppointmentStatus[] = [
  "pending",
  "confirmed",
  "completed",
  "cancelled",
];

const STATUS_META: Record<
  AppointmentStatus,
  {
    label: string;
    dotClass: string;
    pillClass: string;
    activeFilterClass: string;
  }
> = {
  pending: {
    label: "Pendiente",
    dotClass: "bg-amber-500",
    pillClass: "border-amber-400 bg-amber-50 text-amber-950 hover:bg-amber-100",
    activeFilterClass: "border-amber-500 bg-amber-100 text-amber-950 shadow-2xs",
  },
  confirmed: {
    label: "Confirmada",
    dotClass: "bg-emerald-600",
    pillClass:
      "border-emerald-500 bg-emerald-100 text-emerald-950 font-semibold hover:bg-emerald-200/80",
    activeFilterClass:
      "border-emerald-700 bg-emerald-600 text-white shadow-2xs",
  },
  completed: {
    label: "Completada",
    dotClass: "bg-blue-700",
    pillClass:
      "border-blue-500 bg-blue-100 text-blue-950 font-semibold hover:bg-blue-200/80",
    activeFilterClass: "border-blue-800 bg-blue-700 text-white shadow-2xs",
  },
  cancelled: {
    label: "Cancelada",
    dotClass: "bg-rose-500",
    pillClass:
      "border-rose-300 bg-rose-50/85 text-rose-900 line-through opacity-80 hover:opacity-100",
    activeFilterClass: "border-rose-400 bg-rose-100 text-rose-950 shadow-2xs",
  },
};

const WEEKDAY_HEADERS = [
  { short: "L", label: "Lun" },
  { short: "M", label: "Mar" },
  { short: "X", label: "Mié" },
  { short: "J", label: "Jue" },
  { short: "V", label: "Vie" },
  { short: "S", label: "Sáb" },
  { short: "D", label: "Dom" },
];

function parseISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function toISO(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(date.getDate()).padStart(2, "0")}`;
}

function addDays(iso: string, days: number): string {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

function addMonths(iso: string, months: number): string {
  const d = parseISO(iso);
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  return toISO(d);
}

/** Returns Monday..Sunday (7 ISO dates) containing anchorDate. */
export function getWeekDates(anchorDate: string): string[] {
  const d = parseISO(anchorDate);
  const dow = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + diffToMonday);
  return Array.from({ length: 7 }, (_, i) => {
    const copy = new Date(d);
    copy.setDate(d.getDate() + i);
    return toISO(copy);
  });
}

/** Returns a 35 or 42 day Monday-first grid covering the full month of anchorDate. */
export function getMonthGridDates(anchorDate: string): {
  dates: string[];
  monthIndex: number;
  year: number;
} {
  const d = parseISO(anchorDate);
  const year = d.getFullYear();
  const monthIndex = d.getMonth();
  const firstOfMonth = new Date(year, monthIndex, 1);
  const lastOfMonth = new Date(year, monthIndex + 1, 0);

  const firstDow = firstOfMonth.getDay();
  const leadDays = firstDow === 0 ? 6 : firstDow - 1;
  const start = new Date(year, monthIndex, 1 - leadDays);

  const totalCells = leadDays + lastOfMonth.getDate() > 35 ? 42 : 35;
  const dates = Array.from({ length: totalCells }, (_, i) => {
    const cell = new Date(start);
    cell.setDate(start.getDate() + i);
    return toISO(cell);
  });

  return { dates, monthIndex, year };
}

export function getRangeForCalendar(
  granularity: CalendarGranularity,
  anchorDate: string
): { startDate: string; endDate: string } {
  if (granularity === "day") {
    return { startDate: anchorDate, endDate: anchorDate };
  }
  if (granularity === "week") {
    const week = getWeekDates(anchorDate);
    return { startDate: week[0], endDate: week[6] };
  }
  const { dates } = getMonthGridDates(anchorDate);
  return { startDate: dates[0], endDate: dates[dates.length - 1] };
}

export function AdminAgendaCalendar({
  granularity,
  onGranularityChange,
  anchorDate,
  onNavigate,
  appointments,
  blockedDates,
  settings,
  loading,
  selectedAppointment,
  onSelectAppointment,
  updatingApptId,
  onStatusChange,
  onReschedule,
  onEditAppointment,
  onDeleteCancelled,
  onOpenDayList,
}: AdminAgendaCalendarProps) {
  const today = getLocalTodayISO();
  const [activeStatuses, setActiveStatuses] =
    useState<AppointmentStatus[]>(ALL_STATUSES);
  const [selectedMonthDate, setSelectedMonthDate] = useState<string>(anchorDate);
  const [selectedWeekDate, setSelectedWeekDate] = useState<string>(anchorDate);

  const isAllStatusesActive = activeStatuses.length === ALL_STATUSES.length;

  function toggleStatusFilter(status: AppointmentStatus) {
    setActiveStatuses((prev) => {
      if (prev.length === ALL_STATUSES.length) {
        return [status];
      }
      if (prev.includes(status)) {
        const next = prev.filter((s) => s !== status);
        return next.length === 0 ? ALL_STATUSES : next;
      }
      return [...prev, status];
    });
  }

  const statusCounts = useMemo(() => {
    const counts: Record<AppointmentStatus, number> = {
      pending: 0,
      confirmed: 0,
      completed: 0,
      cancelled: 0,
    };
    for (const appt of appointments) {
      counts[appt.status] = (counts[appt.status] ?? 0) + 1;
    }
    return counts;
  }, [appointments]);

  const filteredAppointments = useMemo(
    () => appointments.filter((appt) => activeStatuses.includes(appt.status)),
    [appointments, activeStatuses]
  );

  const appointmentsByDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const appt of filteredAppointments) {
      const list = map.get(appt.appointment_date) ?? [];
      list.push(appt);
      map.set(appt.appointment_date, list);
    }
    return map;
  }, [filteredAppointments]);

  const blockedByDate = useMemo(() => {
    const map = new Map<string, BlockedDate[]>();
    for (const b of blockedDates) {
      const list = map.get(b.blocked_date) ?? [];
      list.push(b);
      map.set(b.blocked_date, list);
    }
    return map;
  }, [blockedDates]);

  const weekDates = useMemo(() => getWeekDates(anchorDate), [anchorDate]);
  const monthGrid = useMemo(() => getMonthGridDates(anchorDate), [anchorDate]);

  // Keep selectedMonthDate inside the visible month grid
  const effectiveMonthDate = useMemo(() => {
    if (monthGrid.dates.includes(selectedMonthDate)) return selectedMonthDate;
    if (monthGrid.dates.includes(today)) return today;
    return anchorDate;
  }, [monthGrid.dates, selectedMonthDate, today, anchorDate]);

  // Keep selectedWeekDate inside the visible week
  const effectiveWeekDate = useMemo(() => {
    if (weekDates.includes(selectedWeekDate)) return selectedWeekDate;
    if (weekDates.includes(today)) return today;
    return anchorDate;
  }, [weekDates, selectedWeekDate, today, anchorDate]);

  const selectedWeekAppts = appointmentsByDate.get(effectiveWeekDate) ?? [];
  const selectedWeekBlocks = blockedByDate.get(effectiveWeekDate) ?? [];

  const headerTitle = useMemo(() => {
    if (granularity === "day") {
      return formatDateSpanish(anchorDate);
    }
    if (granularity === "week") {
      const start = parseISO(weekDates[0]);
      const end = parseISO(weekDates[6]);
      const fmt = new Intl.DateTimeFormat("es-CO", {
        day: "numeric",
        month: "short",
      });
      return `Semana del ${fmt.format(start)} al ${fmt.format(end)}, ${end.getFullYear()}`;
    }
    const dt = parseISO(anchorDate);
    return new Intl.DateTimeFormat("es-CO", {
      month: "long",
      year: "numeric",
    }).format(dt);
  }, [granularity, anchorDate, weekDates]);

  function stepPeriod(dir: -1 | 1) {
    if (granularity === "day") onNavigate(addDays(anchorDate, dir));
    else if (granularity === "week") onNavigate(addDays(anchorDate, dir * 7));
    else onNavigate(addMonths(anchorDate, dir));
  }

  // Day view hourly grid range
  const dayHours = useMemo(() => {
    const startH = Math.max(
      6,
      Math.floor(timeToMinutes(settings.work_start_time) / 60)
    );
    const endH = Math.min(
      22,
      Math.ceil(timeToMinutes(settings.work_end_time) / 60)
    );
    const hours: number[] = [];
    for (let h = startH; h <= endH; h += 1) {
      hours.push(h);
    }
    return { startH, endH, hours };
  }, [settings.work_start_time, settings.work_end_time]);

  const dayAppointments = appointmentsByDate.get(anchorDate) ?? [];
  const dayBlocks = blockedByDate.get(anchorDate) ?? [];
  const dayFullBlock = dayBlocks.find((b) => !b.start_time && !b.end_time);
  const dayHourBlocks = dayBlocks.filter((b) => b.start_time && b.end_time);
  const dayIsWorking = isWorkingDay(anchorDate, settings.working_days);

  const selectedMonthAppts = appointmentsByDate.get(effectiveMonthDate) ?? [];
  const selectedMonthBlocks = blockedByDate.get(effectiveMonthDate) ?? [];

  const HOUR_ROW_PX = 68;

  return (
    <div className="space-y-4">
      {/* Calendar Header Toolbar + Status Legend / Filter */}
      <div className="rounded-3xl border border-border bg-surface p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              aria-label="Anterior"
              className="rounded-xl border border-border bg-bg/50 p-2 text-fg hover:bg-surface-muted cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onNavigate(today);
                setSelectedMonthDate(today);
              }}
              className="rounded-xl border border-border bg-bg/50 px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => stepPeriod(1)}
              aria-label="Siguiente"
              className="rounded-xl border border-border bg-bg/50 p-2 text-fg hover:bg-surface-muted cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
            <h2 className="ml-1 font-display text-lg font-semibold text-fg capitalize sm:text-2xl">
              {headerTitle}
            </h2>
          </div>

          {/* Granularity Switcher: Día | Semana | Mes */}
          <div className="grid grid-cols-3 w-full sm:w-auto sm:inline-flex rounded-xl border border-accent/25 bg-surface-muted p-1">
            {(
              [
                { id: "day", label: "Día" },
                { id: "week", label: "Semana" },
                { id: "month", label: "Mes" },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onGranularityChange(item.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  granularity === item.id
                    ? "bg-accent text-accent-fg shadow-xs"
                    : "text-muted-fg hover:text-fg"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Status Legend & Filter */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3">
          <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-medium text-muted-fg">
            <Filter className="h-3 w-3 text-accent" />
            Estados:
          </span>

          <button
            type="button"
            onClick={() => setActiveStatuses(ALL_STATUSES)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
              isAllStatusesActive
                ? "border-primary bg-primary text-primary-fg shadow-2xs"
                : "border-border bg-bg/50 text-muted-fg hover:text-fg"
            }`}
          >
            <span>Todas</span>
            <span className="opacity-80">({appointments.length})</span>
          </button>

          {ALL_STATUSES.map((status) => {
            const meta = STATUS_META[status];
            const isSelected = activeStatuses.includes(status);
            const isFocused = !isAllStatusesActive && isSelected;
            return (
              <button
                key={status}
                type="button"
                onClick={() => toggleStatusFilter(status)}
                aria-pressed={isSelected}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition cursor-pointer ${
                  isSelected
                    ? isFocused
                      ? `${meta.activeFilterClass} ring-1 ring-current/25`
                      : meta.activeFilterClass
                    : "border-border/70 bg-bg/30 text-muted-fg/65 opacity-60 hover:opacity-100"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full shrink-0 ${meta.dotClass}`}
                />
                <span>{meta.label}</span>
                <span className="opacity-75">({statusCounts[status]})</span>
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-3xl border border-border bg-surface py-16 text-sm text-muted-fg">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando calendario...
        </div>
      ) : (
        <>
          {/* ==================== DAY VIEW ==================== */}
          {granularity === "day" && (
            <div className="rounded-3xl border border-border bg-surface p-4 sm:p-6 shadow-xs space-y-4">
              {!dayIsWorking && (
                <div className="flex items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-950">
                  <Ban className="h-4 w-4 text-amber-700" />
                  Día configurado como no laborable en tus horarios.
                </div>
              )}

              {dayFullBlock && (
                <div className="flex items-center gap-2 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-950">
                  <Ban className="h-4 w-4 text-rose-700" />
                  Día bloqueado completo: {dayFullBlock.reason}
                </div>
              )}

              <div className="relative overflow-x-auto">
                <div
                  className="relative min-w-[300px]"
                  style={{
                    height: `${dayHours.hours.length * HOUR_ROW_PX}px`,
                  }}
                >
                  {/* Hour gridlines */}
                  {dayHours.hours.map((hour, idx) => (
                    <div
                      key={hour}
                      className="absolute inset-x-0 flex items-start border-t border-border/60"
                      style={{
                        top: `${idx * HOUR_ROW_PX}px`,
                        height: `${HOUR_ROW_PX}px`,
                      }}
                    >
                      <span className="w-16 sm:w-20 shrink-0 -mt-2.5 pr-2 sm:pr-3 text-right text-[11px] font-medium text-muted-fg">
                        {formatTime12h(`${String(hour).padStart(2, "0")}:00:00`)}
                      </span>
                      <div className="flex-1 h-full border-l border-border/60" />
                    </div>
                  ))}

                  {/* Blocked hour bands */}
                  {dayHourBlocks.map((block) => {
                    const topMin =
                      timeToMinutes(block.start_time!) - dayHours.startH * 60;
                    const durMin =
                      timeToMinutes(block.end_time!) -
                      timeToMinutes(block.start_time!);
                    const topPx = Math.max(0, (topMin / 60) * HOUR_ROW_PX);
                    const heightPx = Math.max(24, (durMin / 60) * HOUR_ROW_PX);

                    return (
                      <div
                        key={block.id}
                        className="absolute left-18 sm:left-22 right-2 rounded-xl border border-dashed border-amber-400 bg-amber-50/85 px-3 py-1.5 text-xs text-amber-900"
                        style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                      >
                        <span className="font-semibold">
                          Bloqueado ({formatTime12h(block.start_time!)} –{" "}
                          {formatTime12h(block.end_time!)})
                        </span>
                        <span className="ml-2 opacity-80">{block.reason}</span>
                      </div>
                    );
                  })}

                  {/* Appointment blocks */}
                  {dayAppointments.map((appt) => {
                    const topMin =
                      timeToMinutes(appt.start_time) - dayHours.startH * 60;
                    const durMin = Math.max(
                      30,
                      timeToMinutes(appt.end_time) -
                        timeToMinutes(appt.start_time)
                    );
                    const topPx = Math.max(0, (topMin / 60) * HOUR_ROW_PX);
                    const heightPx = Math.max(44, (durMin / 60) * HOUR_ROW_PX - 4);
                    const isSelected = selectedAppointment?.id === appt.id;

                    return (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => onSelectAppointment(appt)}
                        style={{ top: `${topPx + 2}px`, height: `${heightPx}px` }}
                        className={`absolute left-18 sm:left-22 right-2 z-10 flex flex-col justify-center overflow-hidden rounded-xl border px-3 py-1.5 text-left transition cursor-pointer ${
                          STATUS_META[appt.status].pillClass
                        } ${isSelected ? "ring-2 ring-accent shadow-md" : "shadow-2xs"}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-semibold">
                            {formatTime12h(appt.start_time)} –{" "}
                            {formatTime12h(appt.end_time)} · {appt.client_name}
                          </span>
                          <span className="shrink-0 text-[11px] font-semibold">
                            {formatCurrency(
                              Number(appt.total_price),
                              settings.currency_code,
                              settings.currency_locale
                            )}
                          </span>
                        </div>
                        <p className="truncate text-[11px] opacity-85">
                          {appt.main_service_name}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ==================== WEEK VIEW (100% FIT ON MOBILE & DESKTOP) ==================== */}
          {granularity === "week" && (
            <div className="space-y-3">
              {/* Mobile 7-Day Full-Width Strip (Zero Horizontal Scroll) */}
              <div className="w-full overflow-hidden rounded-3xl border border-border bg-surface shadow-xs sm:hidden">
                <div className="grid grid-cols-7 divide-x divide-border/60">
                  {weekDates.map((iso, idx) => {
                    const dt = parseISO(iso);
                    const isToday = iso === today;
                    const isSelectedDay = iso === effectiveWeekDate;
                    const working = isWorkingDay(iso, settings.working_days);
                    const blocks = blockedByDate.get(iso) ?? [];
                    const fullBlock = blocks.find(
                      (b) => !b.start_time && !b.end_time
                    );
                    const appts = appointmentsByDate.get(iso) ?? [];

                    return (
                      <button
                        key={iso}
                        type="button"
                        onClick={() => setSelectedWeekDate(iso)}
                        className={`flex min-w-0 flex-col items-center py-2.5 px-0.5 transition cursor-pointer ${
                          isSelectedDay
                            ? "bg-accent/12 ring-2 ring-inset ring-accent/70"
                            : !working || fullBlock
                            ? "bg-surface-muted/45"
                            : ""
                        }`}
                      >
                        <span className="text-[10px] font-semibold uppercase text-muted-fg">
                          {WEEKDAY_HEADERS[idx]?.short}
                        </span>
                        <span
                          className={`mt-1 flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                            isToday
                              ? "bg-accent text-accent-fg"
                              : isSelectedDay
                              ? "bg-primary text-primary-fg"
                              : "text-fg"
                          }`}
                        >
                          {dt.getDate()}
                        </span>
                        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-0.5 min-h-[10px]">
                          {fullBlock && (
                            <span className="h-1.5 w-3 rounded-full bg-amber-400" />
                          )}
                          {appts.slice(0, 3).map((appt) => (
                            <span
                              key={appt.id}
                              className={`h-1.5 w-1.5 rounded-full ${
                                STATUS_META[appt.status].dotClass
                              }`}
                            />
                          ))}
                          {appts.length > 3 && (
                            <span className="text-[9px] font-bold leading-none text-accent">
                              +{appts.length - 3}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mobile Selected Week Day Details */}
              <div className="rounded-3xl border border-border bg-surface p-4 shadow-xs space-y-3 sm:hidden">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                      Agenda del día
                    </p>
                    <p className="truncate text-sm font-semibold capitalize text-fg">
                      {formatDateSpanish(effectiveWeekDate)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenDayList) {
                        onOpenDayList(effectiveWeekDate);
                      } else {
                        onNavigate(effectiveWeekDate);
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-[11px] font-medium text-fg hover:bg-surface-muted cursor-pointer"
                  >
                    <CalendarDays className="h-3.5 w-3.5 text-accent" />
                    Ver en lista
                  </button>
                </div>

                {selectedWeekBlocks.length > 0 && (
                  <div className="space-y-1">
                    {selectedWeekBlocks.map((b) => (
                      <p
                        key={b.id}
                        className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-950"
                      >
                        Bloqueado
                        {b.start_time && b.end_time
                          ? ` (${formatTime12h(b.start_time)} – ${formatTime12h(
                              b.end_time
                            )})`
                          : " (día completo)"}
                        : {b.reason}
                      </p>
                    ))}
                  </div>
                )}

                {selectedWeekAppts.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-border py-4 text-center text-xs text-muted-fg">
                    No hay citas{" "}
                    {!isAllStatusesActive ? "con el filtro actual " : ""}para
                    este día.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedWeekAppts.map((appt) => (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => onSelectAppointment(appt)}
                        className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-left transition cursor-pointer ${
                          STATUS_META[appt.status].pillClass
                        } ${
                          selectedAppointment?.id === appt.id
                            ? "ring-2 ring-accent"
                            : ""
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold">
                            {formatTime12h(appt.start_time)} –{" "}
                            {formatTime12h(appt.end_time)}
                          </p>
                          <p className="truncate text-xs font-semibold">
                            {appt.client_name}
                          </p>
                          <p className="truncate text-[11px] opacity-80">
                            {appt.main_service_name}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold">
                          {formatCurrency(
                            Number(appt.total_price),
                            settings.currency_code,
                            settings.currency_locale
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Desktop / Tablet 7-Column Full-Width Grid (Zero Horizontal Scroll) */}
              <div className="hidden sm:block w-full overflow-hidden rounded-3xl border border-border bg-surface shadow-xs">
                <div className="grid w-full grid-cols-7 divide-x divide-border/70">
                  {weekDates.map((iso) => {
                    const dt = parseISO(iso);
                    const dayLabel = new Intl.DateTimeFormat("es-CO", {
                      weekday: "short",
                    }).format(dt);
                    const dayNum = dt.getDate();
                    const isToday = iso === today;
                    const working = isWorkingDay(iso, settings.working_days);
                    const blocks = blockedByDate.get(iso) ?? [];
                    const fullBlock = blocks.find(
                      (b) => !b.start_time && !b.end_time
                    );
                    const hourBlocks = blocks.filter(
                      (b) => b.start_time && b.end_time
                    );
                    const appts = appointmentsByDate.get(iso) ?? [];

                    return (
                      <div
                        key={iso}
                        className={`flex min-w-0 min-h-[240px] flex-col ${
                          !working || fullBlock ? "bg-surface-muted/45" : ""
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (onOpenDayList) {
                              onOpenDayList(iso);
                            } else {
                              onNavigate(iso);
                            }
                          }}
                          title="Gestionar este día en vista lista"
                          className={`border-b border-border/70 px-1 py-2.5 text-center transition hover:bg-accent/10 cursor-pointer ${
                            isToday ? "bg-accent/12" : ""
                          }`}
                        >
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-fg truncate">
                            {dayLabel}
                          </p>
                          <p
                            className={`mx-auto mt-1 flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${
                              isToday ? "bg-accent text-accent-fg" : "text-fg"
                            }`}
                          >
                            {dayNum}
                          </p>
                        </button>

                        <div className="flex-1 min-w-0 space-y-1.5 p-1.5 lg:p-2">
                          {!working && (
                            <p className="truncate rounded-lg bg-surface-muted px-1.5 py-1 text-center text-[10px] text-muted-fg">
                              No laborable
                            </p>
                          )}
                          {fullBlock && (
                            <p className="truncate rounded-lg border border-amber-300 bg-amber-50 px-1.5 py-1 text-[10px] font-medium text-amber-900">
                              Bloq: {fullBlock.reason}
                            </p>
                          )}
                          {hourBlocks.map((hb) => (
                            <p
                              key={hb.id}
                              className="truncate rounded-lg border border-dashed border-amber-300 bg-amber-50/70 px-1.5 py-1 text-[10px] text-amber-900"
                            >
                              {formatTime12h(hb.start_time!).replace(" ", "")}–
                              {formatTime12h(hb.end_time!).replace(" ", "")}
                            </p>
                          ))}
                          {appts.map((appt) => (
                            <button
                              key={appt.id}
                              type="button"
                              onClick={() => onSelectAppointment(appt)}
                              className={`w-full min-w-0 rounded-xl border p-1.5 text-left transition cursor-pointer ${
                                STATUS_META[appt.status].pillClass
                              } ${
                                selectedAppointment?.id === appt.id
                                  ? "ring-2 ring-accent"
                                  : ""
                              }`}
                            >
                              <p className="truncate text-[10px] font-bold">
                                {formatTime12h(appt.start_time)}
                              </p>
                              <p className="truncate text-[11px] font-semibold">
                                {appt.client_name}
                              </p>
                              <p className="truncate text-[10px] opacity-80">
                                {appt.main_service_name}
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ==================== MONTH VIEW (100% FIT ON MOBILE & DESKTOP) ==================== */}
          {granularity === "month" && (
            <div className="space-y-3">
              <div className="w-full overflow-hidden rounded-3xl border border-border bg-surface shadow-xs">
                <div className="grid grid-cols-7 border-b border-border/70 bg-surface-muted/50 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-fg">
                  {WEEKDAY_HEADERS.map((item) => (
                    <div key={item.label} className="py-2 sm:py-2.5">
                      <span className="sm:hidden">{item.short}</span>
                      <span className="hidden sm:inline">{item.label}</span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 divide-x divide-y divide-border/60">
                  {monthGrid.dates.map((iso) => {
                    const dt = parseISO(iso);
                    const inMonth = dt.getMonth() === monthGrid.monthIndex;
                    const isToday = iso === today;
                    const isSelectedDay = iso === effectiveMonthDate;
                    const working = isWorkingDay(iso, settings.working_days);
                    const blocks = blockedByDate.get(iso) ?? [];
                    const fullBlock = blocks.find(
                      (b) => !b.start_time && !b.end_time
                    );
                    const appts = appointmentsByDate.get(iso) ?? [];

                    return (
                      <div
                        key={iso}
                        onClick={() => {
                          if (onOpenDayList) {
                            onOpenDayList(iso);
                          } else {
                            setSelectedMonthDate(iso);
                          }
                        }}
                        className={`min-w-0 min-h-[56px] p-1 sm:min-h-[96px] sm:p-1.5 lg:min-h-[106px] lg:p-2 transition cursor-pointer ${
                          isSelectedDay
                            ? "bg-accent/10 ring-2 ring-inset ring-accent/70 sm:ring-1"
                            : !inMonth
                            ? "bg-surface-muted/35 opacity-55"
                            : !working || fullBlock
                            ? "bg-surface-muted/40"
                            : "hover:bg-bg/50"
                        }`}
                      >
                        {/* Day Number Row */}
                        <div className="flex items-center justify-center sm:justify-between gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (onOpenDayList) {
                                onOpenDayList(iso);
                              } else {
                                setSelectedMonthDate(iso);
                              }
                            }}
                            title="Gestionar este día en vista lista"
                            className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] sm:text-xs font-semibold transition cursor-pointer ${
                              isToday
                                ? "bg-accent text-accent-fg"
                                : isSelectedDay
                                ? "bg-primary text-primary-fg sm:bg-transparent sm:text-fg"
                                : "text-fg hover:bg-accent/15"
                            }`}
                          >
                            {dt.getDate()}
                          </button>

                          {appts.length > 0 && (
                            <span className="hidden sm:inline-flex rounded-full bg-accent/12 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                              {appts.length}
                            </span>
                          )}
                        </div>

                        {/* Mobile Compact View: Status Dots */}
                        <div className="mt-1.5 flex sm:hidden flex-wrap items-center justify-center gap-0.5 px-0.5">
                          {fullBlock && (
                            <span
                              title={`Bloqueado: ${fullBlock.reason}`}
                              className="h-1.5 w-3 rounded-full bg-amber-400"
                            />
                          )}
                          {appts.slice(0, 4).map((appt) => (
                            <span
                              key={appt.id}
                              className={`h-1.5 w-1.5 rounded-full ${
                                STATUS_META[appt.status].dotClass
                              }`}
                            />
                          ))}
                          {appts.length > 4 && (
                            <span className="text-[9px] font-bold leading-none text-accent">
                              +{appts.length - 4}
                            </span>
                          )}
                        </div>

                        {/* Desktop Compact Pills */}
                        <div className="mt-1 hidden sm:block space-y-1 min-w-0">
                          {fullBlock && (
                            <p className="truncate rounded bg-amber-100 px-1 py-0.5 text-[10px] font-medium text-amber-900">
                              Bloq: {fullBlock.reason}
                            </p>
                          )}
                          {appts.slice(0, 2).map((appt) => (
                            <button
                              key={appt.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedMonthDate(iso);
                                onSelectAppointment(appt);
                              }}
                              className={`block w-full truncate rounded-md border px-1.5 py-0.5 text-left text-[10px] font-medium transition cursor-pointer ${
                                STATUS_META[appt.status].pillClass
                              }`}
                            >
                              {formatTime12h(appt.start_time).replace(" ", "")}{" "}
                              {appt.client_name}
                            </button>
                          ))}
                          {appts.length > 2 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (onOpenDayList) {
                                  onOpenDayList(iso);
                                } else {
                                  onNavigate(iso);
                                }
                              }}
                              className="block w-full text-left text-[10px] font-semibold text-accent hover:underline cursor-pointer"
                            >
                              +{appts.length - 2} más
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Mobile / Quick Selected Day Summary Card */}
              <div className="rounded-3xl border border-border bg-surface p-4 shadow-xs space-y-3 sm:hidden">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                      Citas del día seleccionado
                    </p>
                    <p className="truncate text-sm font-semibold capitalize text-fg">
                      {formatDateSpanish(effectiveMonthDate)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (onOpenDayList) {
                        onOpenDayList(effectiveMonthDate);
                      } else {
                        onNavigate(effectiveMonthDate);
                      }
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-[11px] font-medium text-fg hover:bg-surface-muted cursor-pointer"
                  >
                    <CalendarDays className="h-3.5 w-3.5 text-accent" />
                    Ver en lista
                  </button>
                </div>

                {selectedMonthBlocks.length > 0 && (
                  <div className="space-y-1">
                    {selectedMonthBlocks.map((b) => (
                      <p
                        key={b.id}
                        className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-950"
                      >
                        Bloqueado
                        {b.start_time && b.end_time
                          ? ` (${formatTime12h(b.start_time)} – ${formatTime12h(
                              b.end_time
                            )})`
                          : " (día completo)"}
                        : {b.reason}
                      </p>
                    ))}
                  </div>
                )}

                {selectedMonthAppts.length === 0 ? (
                  <p className="rounded-2xl border border-dashed border-border py-4 text-center text-xs text-muted-fg">
                    No hay citas{" "}
                    {!isAllStatusesActive ? "con el filtro actual " : ""}para
                    este día.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedMonthAppts.map((appt) => (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => onSelectAppointment(appt)}
                        className={`flex w-full items-center justify-between gap-2 rounded-2xl border px-3 py-2.5 text-left transition cursor-pointer ${
                          STATUS_META[appt.status].pillClass
                        } ${
                          selectedAppointment?.id === appt.id
                            ? "ring-2 ring-accent"
                            : ""
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold">
                            {formatTime12h(appt.start_time)} –{" "}
                            {formatTime12h(appt.end_time)}
                          </p>
                          <p className="truncate text-xs font-semibold">
                            {appt.client_name}
                          </p>
                          <p className="truncate text-[11px] opacity-80">
                            {appt.main_service_name}
                          </p>
                        </div>
                        <span className="shrink-0 text-xs font-semibold">
                          {formatCurrency(
                            Number(appt.total_price),
                            settings.currency_code,
                            settings.currency_locale
                          )}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Selected Appointment Quick Action Drawer */}
      {selectedAppointment && (
        <div className="rounded-3xl border border-accent/50 bg-surface p-5 shadow-md space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={selectedAppointment.status} />
                <span className="inline-flex items-center gap-1 rounded-lg bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-fg">
                  <Clock className="h-3.5 w-3.5 text-accent" />
                  {formatTime12h(selectedAppointment.start_time)} –{" "}
                  {formatTime12h(selectedAppointment.end_time)}
                </span>
                <span className="text-xs font-medium capitalize text-muted-fg">
                  {formatDateSpanish(selectedAppointment.appointment_date)}
                </span>
              </div>
              <h3 className="text-base font-semibold text-fg">
                {selectedAppointment.client_name}{" "}
                <span className="text-xs font-normal text-muted-fg">
                  ({selectedAppointment.client_email})
                </span>
              </h3>
              <p className="text-sm text-fg">
                <strong>{selectedAppointment.main_service_name}</strong> ·{" "}
                {formatDuration(selectedAppointment.total_duration_minutes)} ·{" "}
                <span className="font-semibold text-accent">
                  {formatCurrency(
                    Number(selectedAppointment.total_price),
                    settings.currency_code,
                    settings.currency_locale
                  )}
                </span>
              </p>
              {Array.isArray(selectedAppointment.addons) &&
                selectedAppointment.addons.length > 0 && (
                  <p className="text-xs text-muted-fg">
                    Adicionales:{" "}
                    {selectedAppointment.addons
                      .map((a) =>
                        a.quantity > 1 ? `${a.name} × ${a.quantity}` : a.name
                      )
                      .join(", ")}
                  </p>
                )}
              {selectedAppointment.notes && (
                <p className="text-xs italic text-muted-fg">
                  Nota: “{selectedAppointment.notes}”
                </p>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {onEditAppointment && (
                <button
                  type="button"
                  onClick={() => onEditAppointment(selectedAppointment)}
                  title="Modificar reserva"
                  aria-label="Modificar reserva"
                  className="rounded-full p-1.5 text-muted-fg hover:bg-accent/15 hover:text-accent transition cursor-pointer"
                >
                  <Edit3 className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => onSelectAppointment(null)}
                aria-label="Cerrar detalle"
                className="rounded-full p-1.5 text-muted-fg hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              {selectedAppointment.status === "pending" && (
                <button
                  type="button"
                  disabled={updatingApptId === selectedAppointment.id}
                  onClick={() =>
                    onStatusChange(selectedAppointment.id, "confirmed")
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-emerald-700 disabled:opacity-40 transition cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  Confirmar
                </button>
              )}

              {selectedAppointment.status === "confirmed" && (
                <button
                  type="button"
                  disabled={updatingApptId === selectedAppointment.id}
                  onClick={() =>
                    onStatusChange(selectedAppointment.id, "completed")
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-blue-800 disabled:opacity-40 transition cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Completar
                </button>
              )}

              {selectedAppointment.status === "completed" && (
                <div className="inline-flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-medium text-muted-fg">
                    Cambiar estado:
                  </span>
                  <button
                    type="button"
                    disabled={updatingApptId === selectedAppointment.id}
                    onClick={() =>
                      onStatusChange(selectedAppointment.id, "confirmed")
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-emerald-600 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-600 hover:text-white disabled:opacity-40 transition cursor-pointer"
                  >
                    Confirmada
                  </button>
                  <button
                    type="button"
                    disabled={updatingApptId === selectedAppointment.id}
                    onClick={() =>
                      onStatusChange(selectedAppointment.id, "pending")
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-amber-400 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-200 disabled:opacity-40 transition cursor-pointer"
                  >
                    Pendiente
                  </button>
                  <button
                    type="button"
                    disabled={updatingApptId === selectedAppointment.id}
                    onClick={() =>
                      onStatusChange(selectedAppointment.id, "cancelled")
                    }
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100 disabled:opacity-40 transition cursor-pointer"
                  >
                    Cancelada
                  </button>
                </div>
              )}

              {(selectedAppointment.status === "pending" ||
                selectedAppointment.status === "confirmed") && (
                <button
                  type="button"
                  disabled={updatingApptId === selectedAppointment.id}
                  onClick={() =>
                    onStatusChange(selectedAppointment.id, "cancelled")
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-900 hover:bg-rose-100 disabled:opacity-40 transition cursor-pointer"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Cancelar
                </button>
              )}

              {selectedAppointment.status === "cancelled" && (
                <>
                  <button
                    type="button"
                    onClick={() => onReschedule(selectedAppointment)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg shadow-2xs hover:opacity-90 transition cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Reagendar
                  </button>
                  {onDeleteCancelled && (
                    <button
                      type="button"
                      disabled={updatingApptId === selectedAppointment.id}
                      onClick={() => onDeleteCancelled(selectedAppointment.id)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 hover:bg-rose-100 disabled:opacity-40 transition cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Eliminar
                    </button>
                  )}
                </>
              )}
            </div>

            {selectedAppointment.status === "confirmed" && (
              <AddToCalendarButton
                event={{
                  id: selectedAppointment.id,
                  brandName: settings.brand_name,
                  appointmentDate: selectedAppointment.appointment_date,
                  startTime: selectedAppointment.start_time,
                  endTime: selectedAppointment.end_time,
                  mainServiceName: selectedAppointment.main_service_name,
                  addons: Array.isArray(selectedAppointment.addons)
                    ? selectedAppointment.addons
                    : [],
                  totalDurationMinutes:
                    selectedAppointment.total_duration_minutes,
                  totalPrice: Number(selectedAppointment.total_price),
                  currencyCode: settings.currency_code,
                  currencyLocale: settings.currency_locale,
                  clientName: selectedAppointment.client_name,
                  clientEmail: selectedAppointment.client_email,
                  notes: selectedAppointment.notes,
                  timezone: settings.studio_timezone || "America/Bogota",
                  perspective: "admin",
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
