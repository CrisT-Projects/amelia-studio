"use client";

import { useEffect, useMemo, useRef, useState } from "react";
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
import { InlineAppointmentEditor } from "@/components/InlineAppointmentEditor";
import type {
  Appointment,
  AppointmentStatus,
  BlockedDate,
  Service,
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
  services: Service[];
  settings: SiteSettings;
  loading: boolean;
  selectedAppointment: Appointment | null;
  onSelectAppointment: (appt: Appointment | null) => void;
  updatingApptId: string | null;
  onStatusChange: (appointmentId: string, status: AppointmentStatus) => void;
  onReschedule: (appt: Appointment) => void;
  onEditAppointment?: (appt: Appointment) => void;
  onAppointmentEdited?: (updated: Appointment) => void;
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
    teamsCardClass: string;
    teamsMiniClass: string;
    activeFilterClass: string;
  }
> = {
  pending: {
    label: "Pendiente",
    dotClass: "bg-amber-500",
    teamsCardClass:
      "border-amber-300/90 border-l-amber-500 bg-amber-50/95 text-amber-950 hover:bg-amber-100/90",
    teamsMiniClass:
      "border-l-amber-500 bg-amber-50/95 text-amber-950 hover:bg-amber-100",
    activeFilterClass: "border-amber-500 bg-amber-100 text-amber-950 shadow-2xs",
  },
  confirmed: {
    label: "Confirmada",
    dotClass: "bg-emerald-600",
    teamsCardClass:
      "border-emerald-300/90 border-l-emerald-600 bg-emerald-50/95 text-emerald-950 hover:bg-emerald-100/90",
    teamsMiniClass:
      "border-l-emerald-600 bg-emerald-50/95 text-emerald-950 hover:bg-emerald-100",
    activeFilterClass:
      "border-emerald-700 bg-emerald-600 text-white shadow-2xs",
  },
  completed: {
    label: "Completada",
    dotClass: "bg-blue-700",
    teamsCardClass:
      "border-blue-300/90 border-l-blue-700 bg-blue-50/95 text-blue-950 hover:bg-blue-100/90",
    teamsMiniClass:
      "border-l-blue-700 bg-blue-50/95 text-blue-950 hover:bg-blue-100",
    activeFilterClass: "border-blue-800 bg-blue-700 text-white shadow-2xs",
  },
  cancelled: {
    label: "Cancelada",
    dotClass: "bg-rose-500",
    teamsCardClass:
      "border-rose-300/80 border-l-rose-500 bg-rose-50/85 text-rose-900 opacity-85 hover:opacity-100",
    teamsMiniClass:
      "border-l-rose-500 bg-rose-50/85 text-rose-900 line-through opacity-80 hover:opacity-100",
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

function formatCompactTime(raw: string): string {
  return formatTime12h(raw)
    .replace(":00", "")
    .replace(" AM", "a")
    .replace(" PM", "p");
}

function getFirstName(fullName: string): string {
  const clean = (fullName || "").trim();
  if (!clean) return "Cita";
  return clean.split(/\s+/)[0] || clean;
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

interface PositionedDayEvent {
  appt: Appointment;
  startMin: number;
  endMin: number;
  col: number;
  totalCols: number;
}

/** Assigns side-by-side columns for overlapping appointments (Microsoft Teams / Outlook style). */
function layoutDayEvents(appts: Appointment[]): PositionedDayEvent[] {
  const sorted = [...appts]
    .map((appt) => {
      const startMin = timeToMinutes(appt.start_time);
      const endMin = Math.max(startMin + 30, timeToMinutes(appt.end_time));
      return { appt, startMin, endMin };
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);

  const positioned: PositionedDayEvent[] = [];
  let cluster: {
    appt: Appointment;
    startMin: number;
    endMin: number;
    col: number;
  }[] = [];
  let clusterEnd = -1;
  let colEnds: number[] = [];

  function flushCluster() {
    if (cluster.length === 0) return;
    const totalCols = Math.max(1, colEnds.length);
    for (const item of cluster) {
      positioned.push({ ...item, totalCols });
    }
    cluster = [];
    colEnds = [];
    clusterEnd = -1;
  }

  for (const item of sorted) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) {
      flushCluster();
    }
    let assignedCol = colEnds.findIndex((end) => end <= item.startMin);
    if (assignedCol === -1) {
      assignedCol = colEnds.length;
      colEnds.push(item.endMin);
    } else {
      colEnds[assignedCol] = item.endMin;
    }
    clusterEnd = Math.max(clusterEnd, item.endMin);
    cluster.push({ ...item, col: assignedCol });
  }
  flushCluster();
  return positioned;
}

export function AdminAgendaCalendar({
  granularity,
  onGranularityChange,
  anchorDate,
  onNavigate,
  appointments,
  blockedDates,
  services,
  settings,
  loading,
  selectedAppointment,
  onSelectAppointment,
  updatingApptId,
  onStatusChange,
  onReschedule,
  onEditAppointment,
  onAppointmentEdited,
  onDeleteCancelled,
  onOpenDayList,
}: AdminAgendaCalendarProps) {
  const today = getLocalTodayISO();
  const detailPanelRef = useRef<HTMLDivElement>(null);
  const weekScrollRef = useRef<HTMLDivElement>(null);
  const [activeStatuses, setActiveStatuses] =
    useState<AppointmentStatus[]>(ALL_STATUSES);
  const [selectedMonthDate, setSelectedMonthDate] = useState<string>(anchorDate);
  const [selectedWeekDate, setSelectedWeekDate] = useState<string>(anchorDate);
  const [mobileWeekMode, setMobileWeekMode] = useState<"timeline" | "compact">(
    "timeline"
  );
  const [editingSelectedInline, setEditingSelectedInline] = useState(false);

  const isAllStatusesActive = activeStatuses.length === ALL_STATUSES.length;

  // Reset inline editor & scroll details panel into view whenever selected appointment changes
  useEffect(() => {
    setEditingSelectedInline(false);
    if (selectedAppointment && detailPanelRef.current) {
      detailPanelRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [selectedAppointment?.id]);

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

  const effectiveMonthDate = useMemo(() => {
    if (monthGrid.dates.includes(selectedMonthDate)) return selectedMonthDate;
    if (monthGrid.dates.includes(today)) return today;
    return anchorDate;
  }, [monthGrid.dates, selectedMonthDate, today, anchorDate]);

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

  const dayAppointments = useMemo(
    () => appointmentsByDate.get(anchorDate) ?? [],
    [appointmentsByDate, anchorDate]
  );
  const dayBlocks = blockedByDate.get(anchorDate) ?? [];
  const dayFullBlock = dayBlocks.find((b) => !b.start_time && !b.end_time);
  const dayHourBlocks = dayBlocks.filter((b) => b.start_time && b.end_time);
  const dayIsWorking = isWorkingDay(anchorDate, settings.working_days);

  // Dynamically expand timeline hours for Day View
  const dayHours = useMemo(() => {
    let startH = Math.max(
      0,
      Math.floor(timeToMinutes(settings.work_start_time) / 60)
    );
    let endH = Math.min(
      23,
      Math.ceil(timeToMinutes(settings.work_end_time) / 60)
    );

    for (const appt of dayAppointments) {
      const sH = Math.floor(timeToMinutes(appt.start_time) / 60);
      const eH = Math.ceil(timeToMinutes(appt.end_time) / 60);
      if (sH < startH) startH = Math.max(0, sH);
      if (eH > endH) endH = Math.min(23, eH);
    }

    const hours: number[] = [];
    for (let h = startH; h <= endH; h += 1) {
      hours.push(h);
    }
    return { startH, endH, hours };
  }, [settings.work_start_time, settings.work_end_time, dayAppointments]);

  // Dynamically expand timeline hours for Week View (Microsoft Teams Hourly Grid)
  const weekHours = useMemo(() => {
    let startH = Math.max(
      0,
      Math.floor(timeToMinutes(settings.work_start_time) / 60)
    );
    let endH = Math.min(
      23,
      Math.ceil(timeToMinutes(settings.work_end_time) / 60)
    );

    for (const iso of weekDates) {
      const appts = appointmentsByDate.get(iso) ?? [];
      for (const appt of appts) {
        const sH = Math.floor(timeToMinutes(appt.start_time) / 60);
        const eH = Math.ceil(timeToMinutes(appt.end_time) / 60);
        if (sH < startH) startH = Math.max(0, sH);
        if (eH > endH) endH = Math.min(23, eH);
      }
    }

    const hours: number[] = [];
    for (let h = startH; h <= endH; h += 1) {
      hours.push(h);
    }
    return { startH, endH, hours };
  }, [
    settings.work_start_time,
    settings.work_end_time,
    weekDates,
    appointmentsByDate,
  ]);

  const positionedDayEvents = useMemo(
    () => layoutDayEvents(dayAppointments),
    [dayAppointments]
  );

  // Auto-scroll mobile Week Teams Timeline to today / selected day column when entering Week view
  useEffect(() => {
    if (granularity !== "week" || !weekScrollRef.current) return;
    const targetIdx = weekDates.indexOf(effectiveWeekDate);
    if (targetIdx > 0) {
      const colWidth = 118;
      weekScrollRef.current.scrollTo({
        left: Math.max(0, (targetIdx - 1) * colWidth),
        behavior: "smooth",
      });
    }
  }, [granularity, effectiveWeekDate, weekDates]);

  const selectedMonthAppts = appointmentsByDate.get(effectiveMonthDate) ?? [];
  const selectedMonthBlocks = blockedByDate.get(effectiveMonthDate) ?? [];

  const HOUR_ROW_PX = 64;
  const WEEK_HOUR_ROW_PX = 58;

  function handleSelectEvent(appt: Appointment) {
    onSelectAppointment(appt);
  }

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      {/* Calendar Header Toolbar + Status Legend / Filter */}
      <div className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-border bg-surface p-3.5 sm:p-4 shadow-xs space-y-3">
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
                setSelectedWeekDate(today);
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
          {/* ==================== DAY VIEW (Microsoft Teams Timeline) ==================== */}
          {granularity === "day" && (
            <div className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-border bg-surface p-3.5 sm:p-5 shadow-xs space-y-3">
              {!dayIsWorking && (
                <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950">
                  <Ban className="h-4 w-4 shrink-0 text-amber-700" />
                  Día configurado como no laborable (como administradora puedes agendar igual).
                </div>
              )}

              {dayFullBlock && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-950">
                  <Ban className="h-4 w-4 shrink-0 text-rose-700" />
                  Día bloqueado para clientas: {dayFullBlock.reason}
                </div>
              )}

              <div className="relative overflow-x-auto pt-2">
                <div
                  className="relative min-w-[290px]"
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
                      <span className="w-15 sm:w-20 shrink-0 -mt-2 pr-2 sm:pr-3 text-right text-[11px] font-medium text-muted-fg">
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
                    const heightPx = Math.max(28, (durMin / 60) * HOUR_ROW_PX);

                    return (
                      <div
                        key={block.id}
                        className="pointer-events-none absolute left-16 sm:left-21 right-1 z-0 rounded-lg border border-dashed border-amber-400/90 bg-amber-50/70 px-3 py-1.5 text-[11px] text-amber-900"
                        style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                      >
                        <span className="font-semibold">
                          Bloqueado ({formatTime12h(block.start_time!)} –{" "}
                          {formatTime12h(block.end_time!)})
                        </span>
                        {block.reason && (
                          <span className="ml-1.5 opacity-80">
                            · {block.reason}
                          </span>
                        )}
                      </div>
                    );
                  })}

                  {/* Teams-Style Rectangular Appointment Event Cards */}
                  <div className="pointer-events-none absolute inset-y-0 left-16 sm:left-21 right-1">
                    {positionedDayEvents.map(
                      ({ appt, startMin, endMin, col, totalCols }) => {
                        const topMin = startMin - dayHours.startH * 60;
                        const durMin = Math.max(30, endMin - startMin);
                        const topPx = Math.max(0, (topMin / 60) * HOUR_ROW_PX);
                        const heightPx = Math.max(
                          46,
                          (durMin / 60) * HOUR_ROW_PX - 4
                        );
                        const isSelected = selectedAppointment?.id === appt.id;
                        const widthPct = 100 / totalCols;
                        const leftPct = col * widthPct;

                        return (
                          <button
                            key={appt.id}
                            type="button"
                            data-calendar-event="true"
                            onClick={() => handleSelectEvent(appt)}
                            style={{
                              top: `${topPx + 2}px`,
                              height: `${heightPx}px`,
                              left: `calc(${leftPct}% + 2px)`,
                              width: `calc(${widthPct}% - 4px)`,
                            }}
                            className={`pointer-events-auto absolute z-10 flex flex-col justify-start overflow-hidden rounded-lg border border-l-4 px-2.5 py-1.5 text-left transition cursor-pointer ${
                              STATUS_META[appt.status].teamsCardClass
                            } ${
                              isSelected
                                ? "ring-2 ring-accent shadow-md z-20"
                                : "shadow-xs hover:shadow-sm"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <p className="truncate text-xs font-bold leading-snug">
                                {appt.client_name}
                              </p>
                              <span className="shrink-0 text-[11px] font-bold">
                                {formatCurrency(
                                  Number(appt.total_price),
                                  settings.currency_code,
                                  settings.currency_locale
                                )}
                              </span>
                            </div>
                            <p className="truncate text-[11px] font-medium opacity-85">
                              {formatTime12h(appt.start_time)} –{" "}
                              {formatTime12h(appt.end_time)}
                            </p>
                            {heightPx >= 64 && (
                              <p className="mt-0.5 truncate text-[11px] opacity-80">
                                {appt.main_service_name}
                              </p>
                            )}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ==================== WEEK VIEW (Microsoft Teams Hourly Grid on Mobile & Desktop!) ==================== */}
          {granularity === "week" && (
            <div className="space-y-3">
              {/* Mobile Quick Mode Switcher: Teams Timeline Grid (default) vs Compact Day Strip */}
              <div className="flex items-center justify-between gap-2 sm:hidden">
                <span className="text-[11px] text-muted-fg">
                  {mobileWeekMode === "timeline"
                    ? "Desliza horizontalmente para ver los 7 días"
                    : "Toca un día para ver sus citas"}
                </span>
                <div className="inline-flex rounded-xl border border-border bg-surface p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMobileWeekMode("timeline")}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                      mobileWeekMode === "timeline"
                        ? "bg-primary text-primary-fg"
                        : "text-muted-fg"
                    }`}
                  >
                    Cuadrícula
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileWeekMode("compact")}
                    className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                      mobileWeekMode === "compact"
                        ? "bg-primary text-primary-fg"
                        : "text-muted-fg"
                    }`}
                  >
                    Compacta
                  </button>
                </div>
              </div>

              {/* Microsoft Teams Hourly 7-Day Timeline Grid (Always shown on Desktop; default on Mobile!) */}
              <div
                className={`${
                  mobileWeekMode === "compact" ? "hidden sm:block" : "block"
                } w-full overflow-hidden rounded-3xl border border-border bg-surface shadow-xs`}
              >
                <div
                  ref={weekScrollRef}
                  className="w-full overflow-x-auto"
                >
                  <div className="min-w-[880px] lg:min-w-0 w-full">
                    {/* Sticky Top Day Headers Row */}
                    <div className="flex border-b border-border/70 bg-surface">
                      <div className="sticky left-0 z-20 w-13 sm:w-16 shrink-0 border-r border-border/70 bg-surface" />
                      <div className="grid flex-1 grid-cols-7 divide-x divide-border/70">
                        {weekDates.map((iso) => {
                          const dt = parseISO(iso);
                          const dayLabel = new Intl.DateTimeFormat("es-CO", {
                            weekday: "short",
                          }).format(dt);
                          const dayNum = dt.getDate();
                          const isToday = iso === today;
                          const blocks = blockedByDate.get(iso) ?? [];
                          const fullBlock = blocks.find(
                            (b) => !b.start_time && !b.end_time
                          );
                          const working = isWorkingDay(
                            iso,
                            settings.working_days
                          );

                          return (
                            <button
                              key={iso}
                              type="button"
                              onClick={() => {
                                onGranularityChange("day");
                                onNavigate(iso);
                              }}
                              title="Abrir este día en vista Día"
                              className={`min-w-0 px-1.5 py-2 text-left transition hover:bg-accent/10 cursor-pointer ${
                                isToday
                                  ? "border-t-2 border-t-accent bg-accent/8"
                                  : !working || fullBlock
                                  ? "bg-surface-muted/40"
                                  : ""
                              }`}
                            >
                              <p
                                className={`text-sm font-bold leading-none ${
                                  isToday ? "text-accent" : "text-fg"
                                }`}
                              >
                                {dayNum}
                              </p>
                              <p className="mt-0.5 truncate text-[11px] font-medium capitalize text-muted-fg">
                                {dayLabel}
                                {fullBlock
                                  ? " · Bloq."
                                  : !working
                                  ? " · No lab."
                                  : ""}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Hourly Body with Sticky Left Time Column */}
                    <div
                      className="relative flex"
                      style={{
                        height: `${weekHours.hours.length * WEEK_HOUR_ROW_PX}px`,
                      }}
                    >
                      {/* Sticky Left Time Labels */}
                      <div className="sticky left-0 z-20 w-13 sm:w-16 shrink-0 border-r border-border/70 bg-surface">
                        {weekHours.hours.map((hour, idx) => (
                          <div
                            key={hour}
                            style={{
                              top: `${idx * WEEK_HOUR_ROW_PX}px`,
                              height: `${WEEK_HOUR_ROW_PX}px`,
                            }}
                            className="absolute inset-x-0 border-t border-border/50 pr-1.5 pt-1 text-right text-[10px] font-medium text-muted-fg"
                          >
                            {formatTime12h(
                              `${String(hour).padStart(2, "0")}:00:00`
                            ).replace(":00 ", " ")}
                          </div>
                        ))}
                      </div>

                      {/* 7 Day Columns */}
                      <div className="relative grid flex-1 grid-cols-7 divide-x divide-border/70">
                        {weekDates.map((iso) => {
                          const working = isWorkingDay(
                            iso,
                            settings.working_days
                          );
                          const blocks = blockedByDate.get(iso) ?? [];
                          const fullBlock = blocks.find(
                            (b) => !b.start_time && !b.end_time
                          );
                          const hourBlocks = blocks.filter(
                            (b) => b.start_time && b.end_time
                          );
                          const appts = appointmentsByDate.get(iso) ?? [];
                          const positioned = layoutDayEvents(appts);

                          return (
                            <div
                              key={iso}
                              className={`relative min-w-0 h-full ${
                                !working || fullBlock
                                  ? "bg-surface-muted/35"
                                  : ""
                              }`}
                            >
                              {/* Hour divider lines */}
                              {weekHours.hours.map((hour, idx) => (
                                <div
                                  key={hour}
                                  style={{
                                    top: `${idx * WEEK_HOUR_ROW_PX}px`,
                                    height: `${WEEK_HOUR_ROW_PX}px`,
                                  }}
                                  className="pointer-events-none absolute inset-x-0 border-t border-border/50"
                                />
                              ))}

                              {/* Blocked hour bands */}
                              {hourBlocks.map((block) => {
                                const topMin =
                                  timeToMinutes(block.start_time!) -
                                  weekHours.startH * 60;
                                const durMin =
                                  timeToMinutes(block.end_time!) -
                                  timeToMinutes(block.start_time!);
                                const topPx = Math.max(
                                  0,
                                  (topMin / 60) * WEEK_HOUR_ROW_PX
                                );
                                const heightPx = Math.max(
                                  20,
                                  (durMin / 60) * WEEK_HOUR_ROW_PX
                                );
                                return (
                                  <div
                                    key={block.id}
                                    style={{
                                      top: `${topPx}px`,
                                      height: `${heightPx}px`,
                                    }}
                                    className="pointer-events-none absolute inset-x-0.5 z-0 rounded border border-dashed border-amber-400/80 bg-amber-50/70 px-1 py-0.5 text-[9px] font-medium text-amber-900 overflow-hidden"
                                  >
                                    Bloq.
                                  </div>
                                );
                              })}

                              {/* Teams-Style Positioned Appointment Blocks */}
                              {positioned.map(
                                ({ appt, startMin, endMin, col, totalCols }) => {
                                  const topMin = startMin - weekHours.startH * 60;
                                  const durMin = Math.max(30, endMin - startMin);
                                  const topPx = Math.max(
                                    0,
                                    (topMin / 60) * WEEK_HOUR_ROW_PX
                                  );
                                  const heightPx = Math.max(
                                    40,
                                    (durMin / 60) * WEEK_HOUR_ROW_PX - 3
                                  );
                                  const isSelected =
                                    selectedAppointment?.id === appt.id;
                                  const widthPct = 100 / totalCols;
                                  const leftPct = col * widthPct;

                                  return (
                                    <button
                                      key={appt.id}
                                      type="button"
                                      data-calendar-event="true"
                                      onClick={() => handleSelectEvent(appt)}
                                      style={{
                                        top: `${topPx + 1}px`,
                                        height: `${heightPx}px`,
                                        left: `calc(${leftPct}% + 2px)`,
                                        width: `calc(${widthPct}% - 4px)`,
                                      }}
                                      className={`absolute z-10 flex flex-col justify-start overflow-hidden rounded-md border border-l-[3px] px-1.5 py-1 text-left transition cursor-pointer ${
                                        STATUS_META[appt.status].teamsCardClass
                                      } ${
                                        isSelected
                                          ? "ring-2 ring-accent shadow-md z-20"
                                          : "shadow-2xs"
                                      }`}
                                    >
                                      <p className="truncate text-[10px] font-bold leading-tight">
                                        {appt.client_name}
                                      </p>
                                      <p className="truncate text-[9px] font-medium opacity-85 leading-tight">
                                        {formatCompactTime(appt.start_time)}–
                                        {formatCompactTime(appt.end_time)}
                                      </p>
                                      {heightPx >= 52 && (
                                        <p className="mt-0.5 truncate text-[9px] opacity-80 leading-tight">
                                          {appt.main_service_name}
                                        </p>
                                      )}
                                    </button>
                                  );
                                }
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Optional Compact Mobile Week View (when toggled to "Compacta") */}
              {mobileWeekMode === "compact" && (
                <div className="space-y-3 sm:hidden">
                  <div className="w-full overflow-hidden rounded-3xl border border-border bg-surface shadow-xs">
                    <div className="grid grid-cols-7 divide-x divide-border/60">
                      {weekDates.map((iso, idx) => {
                        const dt = parseISO(iso);
                        const isToday = iso === today;
                        const isSelectedDay = iso === effectiveWeekDate;
                        const working = isWorkingDay(
                          iso,
                          settings.working_days
                        );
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

                  <div className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-border bg-surface p-4 shadow-xs space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                          Citas del día · Toca una para gestionar
                        </p>
                        <p className="text-sm font-semibold capitalize text-fg break-words leading-snug">
                          {formatDateSpanish(effectiveWeekDate)}
                        </p>
                      </div>
                      {onOpenDayList && (
                        <button
                          type="button"
                          onClick={() => onOpenDayList(effectiveWeekDate)}
                          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-[11px] font-medium text-fg hover:bg-surface-muted cursor-pointer"
                        >
                          <CalendarDays className="h-3.5 w-3.5 text-accent" />
                          Lista
                        </button>
                      )}
                    </div>

                    {selectedWeekBlocks.length > 0 && (
                      <div className="space-y-1">
                        {selectedWeekBlocks.map((b) => (
                          <p
                            key={b.id}
                            className="rounded-lg border border-dashed border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-950 break-words"
                          >
                            Bloqueado
                            {b.start_time && b.end_time
                              ? ` (${formatTime12h(
                                  b.start_time
                                )} – ${formatTime12h(b.end_time)})`
                              : " (día completo)"}
                            : {b.reason}
                          </p>
                        ))}
                      </div>
                    )}

                    {selectedWeekAppts.length === 0 ? (
                      <p className="rounded-2xl border border-dashed border-border py-4 text-center text-xs text-muted-fg">
                        No hay citas{" "}
                        {!isAllStatusesActive ? "con el filtro actual " : ""}
                        para este día.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-2 min-w-0">
                        {selectedWeekAppts.map((appt) => (
                          <button
                            key={appt.id}
                            type="button"
                            data-calendar-event="true"
                            onClick={() => handleSelectEvent(appt)}
                            className={`flex w-full min-w-0 max-w-full items-center justify-between gap-2 overflow-hidden rounded-lg border border-l-4 px-3 py-2 text-left transition cursor-pointer ${
                              STATUS_META[appt.status].teamsCardClass
                            } ${
                              selectedAppointment?.id === appt.id
                                ? "ring-2 ring-accent shadow-sm"
                                : ""
                            }`}
                          >
                            <div className="min-w-0 flex-1 overflow-hidden">
                              <p className="truncate text-[11px] font-bold opacity-85">
                                {formatTime12h(appt.start_time)} –{" "}
                                {formatTime12h(appt.end_time)}
                              </p>
                              <p className="truncate text-xs font-bold">
                                {appt.client_name}
                              </p>
                              <p className="truncate text-[11px] opacity-80">
                                {appt.main_service_name}
                              </p>
                            </div>
                            <span className="shrink-0 whitespace-nowrap text-xs font-bold">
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
            </div>
          )}

          {/* ==================== MONTH VIEW (Microsoft Teams Month with Preview Chips on Mobile AND Desktop!) ==================== */}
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
                        onClick={() => setSelectedMonthDate(iso)}
                        className={`min-w-0 min-h-[78px] p-0.5 sm:min-h-[108px] sm:p-1.5 lg:min-h-[118px] lg:p-2 transition cursor-pointer ${
                          isSelectedDay
                            ? "bg-accent/10 ring-2 ring-inset ring-accent/70"
                            : !inMonth
                            ? "bg-surface-muted/35 opacity-55"
                            : !working || fullBlock
                            ? "bg-surface-muted/40"
                            : "hover:bg-bg/50"
                        }`}
                      >
                        {/* Day Number Row */}
                        <div className="flex items-center justify-between gap-0.5 px-0.5">
                          <span
                            className={`flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full text-[10px] sm:text-xs font-semibold ${
                              isToday
                                ? "bg-accent text-accent-fg"
                                : isSelectedDay
                                ? "bg-primary text-primary-fg"
                                : "text-fg"
                            }`}
                          >
                            {dt.getDate()}
                          </span>

                          {appts.length > 0 && (
                            <span className="hidden sm:inline-flex rounded-full bg-accent/12 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                              {appts.length}
                            </span>
                          )}
                        </div>

                        {/* Mobile Teams-Style Mini Preview Bars (fits cleanly inside 7-col grid, zero overflow!) */}
                        <div className="mt-1 space-y-0.5 sm:hidden min-w-0">
                          {fullBlock && (
                            <p className="truncate rounded-r-[3px] border-l-2 border-l-amber-500 bg-amber-50 px-0.5 text-[8px] font-semibold text-amber-900 leading-tight">
                              Bloq.
                            </p>
                          )}
                          {appts.slice(0, 2).map((appt) => {
                            const isSelected =
                              selectedAppointment?.id === appt.id;
                            return (
                              <button
                                key={appt.id}
                                type="button"
                                data-calendar-event="true"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedMonthDate(iso);
                                  handleSelectEvent(appt);
                                }}
                                className={`block w-full truncate rounded-r-[3px] border-l-2 px-0.5 py-[1px] text-left text-[8.5px] font-semibold leading-tight transition cursor-pointer ${
                                  STATUS_META[appt.status].teamsMiniClass
                                } ${isSelected ? "ring-1 ring-accent" : ""}`}
                              >
                                {formatCompactTime(appt.start_time)}{" "}
                                {getFirstName(appt.client_name)}
                              </button>
                            );
                          })}
                          {appts.length > 2 && (
                            <p className="px-0.5 text-[8.5px] font-bold leading-tight text-accent">
                              +{appts.length - 2}
                            </p>
                          )}
                        </div>

                        {/* Desktop Teams-Style Compact Preview Bars */}
                        <div className="mt-1 hidden sm:block space-y-1 min-w-0">
                          {fullBlock && (
                            <p className="truncate rounded border border-dashed border-amber-300 bg-amber-50 px-1 py-0.5 text-[10px] font-medium text-amber-900">
                              Bloq: {fullBlock.reason}
                            </p>
                          )}
                          {appts.slice(0, 3).map((appt) => {
                            const isSelected =
                              selectedAppointment?.id === appt.id;
                            return (
                              <button
                                key={appt.id}
                                type="button"
                                data-calendar-event="true"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedMonthDate(iso);
                                  handleSelectEvent(appt);
                                }}
                                className={`block w-full truncate rounded-r-md border-l-[3px] px-1.5 py-0.5 text-left text-[10px] font-semibold transition cursor-pointer ${
                                  STATUS_META[appt.status].teamsMiniClass
                                } ${isSelected ? "ring-1 ring-accent" : ""}`}
                              >
                                {formatCompactTime(appt.start_time)}{" "}
                                {appt.client_name}
                              </button>
                            );
                          })}
                          {appts.length > 3 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedMonthDate(iso);
                              }}
                              className="block w-full text-left text-[10px] font-semibold text-accent hover:underline cursor-pointer"
                            >
                              +{appts.length - 3} más
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Selected Month Day Preview Strip (Mobile AND Desktop — tap any card to open Details below!) */}
              <div className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-border bg-surface p-4 shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-accent leading-snug">
                      Vista previa del día · Toca una cita para ver detalles
                    </p>
                    <p className="mt-0.5 text-sm font-semibold capitalize text-fg break-words leading-snug">
                      {formatDateSpanish(effectiveMonthDate)} (
                      {selectedMonthAppts.length}{" "}
                      {selectedMonthAppts.length === 1 ? "cita" : "citas"})
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onGranularityChange("day");
                        onNavigate(effectiveMonthDate);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-[11px] font-medium text-fg hover:bg-surface-muted cursor-pointer"
                    >
                      <Clock className="h-3.5 w-3.5 text-accent" />
                      Ver día
                    </button>
                    {onOpenDayList && (
                      <button
                        type="button"
                        onClick={() => onOpenDayList(effectiveMonthDate)}
                        className="inline-flex items-center gap-1 rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-[11px] font-medium text-fg hover:bg-surface-muted cursor-pointer"
                      >
                        <CalendarDays className="h-3.5 w-3.5 text-accent" />
                        Ver en lista
                      </button>
                    )}
                  </div>
                </div>

                {selectedMonthBlocks.length > 0 && (
                  <div className="space-y-1">
                    {selectedMonthBlocks.map((b) => (
                      <p
                        key={b.id}
                        className="rounded-lg border border-dashed border-amber-300 bg-amber-50 px-3 py-1.5 text-xs text-amber-950 break-words"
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
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 min-w-0">
                    {selectedMonthAppts.map((appt) => (
                      <button
                        key={appt.id}
                        type="button"
                        data-calendar-event="true"
                        onClick={() => handleSelectEvent(appt)}
                        className={`flex w-full min-w-0 max-w-full items-center justify-between gap-2 overflow-hidden rounded-lg border border-l-4 px-3 py-2 text-left transition cursor-pointer ${
                          STATUS_META[appt.status].teamsCardClass
                        } ${
                          selectedAppointment?.id === appt.id
                            ? "ring-2 ring-accent shadow-sm"
                            : ""
                        }`}
                      >
                        <div className="min-w-0 flex-1 overflow-hidden">
                          <p className="truncate text-[11px] font-bold opacity-85">
                            {formatTime12h(appt.start_time)} –{" "}
                            {formatTime12h(appt.end_time)}
                          </p>
                          <p className="truncate text-xs font-bold">
                            {appt.client_name}
                          </p>
                          <p className="truncate text-[11px] opacity-80">
                            {appt.main_service_name}
                          </p>
                        </div>
                        <span className="shrink-0 whitespace-nowrap text-xs font-bold">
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

      {/* Selected Appointment Quick Action & Inline Edit Details Panel (Below Day, Week, and Month) */}
      {selectedAppointment && (
        <div
          ref={detailPanelRef}
          className="min-w-0 max-w-full overflow-hidden"
        >
          {editingSelectedInline ? (
            <InlineAppointmentEditor
              appointment={selectedAppointment}
              services={services}
              blockedDates={blockedDates}
              settings={settings}
              onCancel={() => setEditingSelectedInline(false)}
              onSaved={(updated) => {
                setEditingSelectedInline(false);
                onSelectAppointment(updated);
                onAppointmentEdited?.(updated);
              }}
            />
          ) : (
            <div className="min-w-0 max-w-full overflow-hidden rounded-3xl border-2 border-accent/55 bg-surface p-4 sm:p-5 shadow-md space-y-4">
              <div className="flex items-start justify-between gap-2 sm:gap-3 min-w-0">
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={selectedAppointment.status} />
                    <span className="inline-flex items-center gap-1 rounded-lg bg-surface-muted px-2.5 py-0.5 text-xs font-semibold text-fg">
                      <Clock className="h-3.5 w-3.5 text-accent" />
                      {formatTime12h(selectedAppointment.start_time)} –{" "}
                      {formatTime12h(selectedAppointment.end_time)}
                    </span>
                    <span className="text-xs font-medium capitalize text-muted-fg break-words">
                      {formatDateSpanish(selectedAppointment.appointment_date)}
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-fg break-words">
                    {selectedAppointment.client_name}{" "}
                    <span className="text-xs font-normal text-muted-fg break-all">
                      ({selectedAppointment.client_email})
                    </span>
                  </h3>
                  <p className="text-sm text-fg break-words">
                    <strong>{selectedAppointment.main_service_name}</strong> ·{" "}
                    {formatDuration(selectedAppointment.total_duration_minutes)} ·{" "}
                    <span className="font-semibold text-accent whitespace-nowrap">
                      {formatCurrency(
                        Number(selectedAppointment.total_price),
                        settings.currency_code,
                        settings.currency_locale
                      )}
                    </span>
                  </p>
                  {Array.isArray(selectedAppointment.addons) &&
                    selectedAppointment.addons.length > 0 && (
                      <p className="text-xs text-muted-fg break-words">
                        Adicionales:{" "}
                        {selectedAppointment.addons
                          .map((a) =>
                            a.quantity > 1
                              ? `${a.name} × ${a.quantity}`
                              : a.name
                          )
                          .join(", ")}
                      </p>
                    )}
                  {selectedAppointment.notes && (
                    <p className="text-xs italic text-muted-fg break-words">
                      Nota: “{selectedAppointment.notes}”
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      if (onAppointmentEdited) {
                        setEditingSelectedInline(true);
                      } else {
                        onEditAppointment?.(selectedAppointment);
                      }
                    }}
                    title="Modificar reserva en esta tarjeta"
                    aria-label="Modificar reserva"
                    className="inline-flex items-center gap-1 rounded-xl border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-xs font-semibold text-accent hover:bg-accent hover:text-accent-fg transition cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Editar</span>
                  </button>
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
                          onClick={() =>
                            onDeleteCancelled(selectedAppointment.id)
                          }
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
      )}
    </div>
  );
}
