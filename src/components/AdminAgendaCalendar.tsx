"use client";

import { useMemo } from "react";
import {
  Ban,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  RefreshCw,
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
}

const STATUS_PILL_CLASSES: Record<AppointmentStatus, string> = {
  pending: "border-amber-300 bg-amber-50 text-amber-950 hover:bg-amber-100",
  confirmed: "border-emerald-300 bg-emerald-50 text-emerald-950 hover:bg-emerald-100",
  completed: "border-sky-300 bg-sky-50 text-sky-950 hover:bg-sky-100",
  cancelled: "border-rose-200 bg-rose-50/70 text-rose-800 line-through opacity-70 hover:opacity-100",
};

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
}: AdminAgendaCalendarProps) {
  const today = getLocalTodayISO();

  const appointmentsByDate = useMemo(() => {
    const map = new Map<string, Appointment[]>();
    for (const appt of appointments) {
      const list = map.get(appt.appointment_date) ?? [];
      list.push(appt);
      map.set(appt.appointment_date, list);
    }
    return map;
  }, [appointments]);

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

  const HOUR_ROW_PX = 68;

  return (
    <div className="space-y-4">
      {/* Calendar Header Toolbar */}
      <div className="flex flex-col gap-3 rounded-3xl border border-border bg-surface p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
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
            onClick={() => onNavigate(today)}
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
          <h2 className="ml-1 font-display text-xl font-semibold text-fg capitalize sm:text-2xl">
            {headerTitle}
          </h2>
        </div>

        {/* Granularity Switcher: Día | Semana | Mes */}
        <div className="inline-flex rounded-xl border border-accent/25 bg-surface-muted p-1 self-start sm:self-auto">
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
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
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
                  className="relative min-w-[320px]"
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
                      <span className="w-20 shrink-0 -mt-2.5 pr-3 text-right text-[11px] font-medium text-muted-fg">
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
                        className="absolute left-22 right-2 rounded-xl border border-dashed border-amber-400 bg-amber-50/85 px-3 py-1.5 text-xs text-amber-900"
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
                        className={`absolute left-22 right-2 z-10 flex flex-col justify-center overflow-hidden rounded-xl border px-3 py-1.5 text-left transition cursor-pointer ${
                          STATUS_PILL_CLASSES[appt.status]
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

          {/* ==================== WEEK VIEW ==================== */}
          {granularity === "week" && (
            <div className="overflow-x-auto rounded-3xl border border-border bg-surface shadow-xs">
              <div className="grid min-w-[760px] grid-cols-7 divide-x divide-border/70">
                {weekDates.map((iso) => {
                  const dt = parseISO(iso);
                  const dayLabel = new Intl.DateTimeFormat("es-CO", {
                    weekday: "short",
                  }).format(dt);
                  const dayNum = dt.getDate();
                  const isToday = iso === today;
                  const working = isWorkingDay(iso, settings.working_days);
                  const blocks = blockedByDate.get(iso) ?? [];
                  const fullBlock = blocks.find((b) => !b.start_time && !b.end_time);
                  const hourBlocks = blocks.filter((b) => b.start_time && b.end_time);
                  const appts = appointmentsByDate.get(iso) ?? [];

                  return (
                    <div
                      key={iso}
                      className={`flex min-h-[260px] flex-col ${
                        !working || fullBlock ? "bg-surface-muted/45" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onNavigate(iso);
                          onGranularityChange("day");
                        }}
                        className={`border-b border-border/70 px-2 py-3 text-center transition hover:bg-accent/10 cursor-pointer ${
                          isToday ? "bg-accent/12" : ""
                        }`}
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-fg">
                          {dayLabel}
                        </p>
                        <p
                          className={`mx-auto mt-1 flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${
                            isToday
                              ? "bg-accent text-accent-fg"
                              : "text-fg"
                          }`}
                        >
                          {dayNum}
                        </p>
                      </button>

                      <div className="flex-1 space-y-1.5 p-2">
                        {!working && (
                          <p className="rounded-lg bg-surface-muted px-2 py-1 text-center text-[10px] text-muted-fg">
                            No laborable
                          </p>
                        )}
                        {fullBlock && (
                          <p className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[10px] font-medium text-amber-900">
                            Bloq: {fullBlock.reason}
                          </p>
                        )}
                        {hourBlocks.map((hb) => (
                          <p
                            key={hb.id}
                            className="rounded-lg border border-dashed border-amber-300 bg-amber-50/70 px-2 py-1 text-[10px] text-amber-900"
                          >
                            {formatTime12h(hb.start_time!)}–
                            {formatTime12h(hb.end_time!)} ({hb.reason})
                          </p>
                        ))}
                        {appts.map((appt) => (
                          <button
                            key={appt.id}
                            type="button"
                            onClick={() => onSelectAppointment(appt)}
                            className={`w-full rounded-xl border p-2 text-left transition cursor-pointer ${
                              STATUS_PILL_CLASSES[appt.status]
                            } ${
                              selectedAppointment?.id === appt.id
                                ? "ring-2 ring-accent"
                                : ""
                            }`}
                          >
                            <p className="text-[10px] font-bold">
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
          )}

          {/* ==================== MONTH VIEW ==================== */}
          {granularity === "month" && (
            <div className="overflow-x-auto rounded-3xl border border-border bg-surface shadow-xs">
              <div className="min-w-[680px]">
                <div className="grid grid-cols-7 border-b border-border/70 bg-surface-muted/50 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-fg">
                  {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map(
                    (label) => (
                      <div key={label} className="py-2.5">
                        {label}
                      </div>
                    )
                  )}
                </div>

                <div className="grid grid-cols-7 divide-x divide-y divide-border/60">
                  {monthGrid.dates.map((iso) => {
                    const dt = parseISO(iso);
                    const inMonth = dt.getMonth() === monthGrid.monthIndex;
                    const isToday = iso === today;
                    const working = isWorkingDay(iso, settings.working_days);
                    const blocks = blockedByDate.get(iso) ?? [];
                    const fullBlock = blocks.find(
                      (b) => !b.start_time && !b.end_time
                    );
                    const appts = appointmentsByDate.get(iso) ?? [];

                    return (
                      <div
                        key={iso}
                        className={`min-h-[112px] p-2 transition ${
                          !inMonth
                            ? "bg-surface-muted/35 opacity-55"
                            : !working || fullBlock
                            ? "bg-surface-muted/40"
                            : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              onNavigate(iso);
                              onGranularityChange("day");
                            }}
                            className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold transition cursor-pointer ${
                              isToday
                                ? "bg-accent text-accent-fg"
                                : "text-fg hover:bg-accent/15"
                            }`}
                          >
                            {dt.getDate()}
                          </button>

                          {appts.length > 0 && (
                            <span className="rounded-full bg-accent/12 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                              {appts.length}
                            </span>
                          )}
                        </div>

                        <div className="mt-1.5 space-y-1">
                          {fullBlock && (
                            <p className="truncate rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                              Bloq: {fullBlock.reason}
                            </p>
                          )}
                          {appts.slice(0, 3).map((appt) => (
                            <button
                              key={appt.id}
                              type="button"
                              onClick={() => onSelectAppointment(appt)}
                              className={`block w-full truncate rounded-md border px-1.5 py-0.5 text-left text-[10px] font-medium transition cursor-pointer ${
                                STATUS_PILL_CLASSES[appt.status]
                              }`}
                            >
                              {formatTime12h(appt.start_time).replace(" ", "")}{" "}
                              {appt.client_name}
                            </button>
                          ))}
                          {appts.length > 3 && (
                            <button
                              type="button"
                              onClick={() => {
                                onNavigate(iso);
                                onGranularityChange("day");
                              }}
                              className="block w-full text-left text-[10px] font-semibold text-accent hover:underline cursor-pointer"
                            >
                              +{appts.length - 3} más...
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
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
            <button
              type="button"
              onClick={() => onSelectAppointment(null)}
              className="rounded-full p-1.5 text-muted-fg hover:bg-surface-muted cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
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
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-900 hover:bg-emerald-100 disabled:opacity-40 transition cursor-pointer"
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
                  className="inline-flex items-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-900 hover:bg-sky-100 disabled:opacity-40 transition cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Completar
                </button>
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
                <button
                  type="button"
                  onClick={() => onReschedule(selectedAppointment)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-3.5 py-2 text-xs font-semibold text-accent-fg shadow-2xs hover:opacity-90 transition cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Reagendar
                </button>
              )}
            </div>

            {selectedAppointment.status !== "cancelled" && (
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
