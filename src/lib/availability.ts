import type { BusySlot } from "./types";

export interface TimeSlotOption {
  startTime: string; // HH:MM:SS
  endTime: string; // HH:MM:SS
  startLabel: string; // e.g., 9:00 AM
  endLabel: string; // e.g., 10:30 AM
}

export const WEEKDAYS_ES: { day: number; short: string; label: string }[] = [
  { day: 1, short: "Lun", label: "Lunes" },
  { day: 2, short: "Mar", label: "Martes" },
  { day: 3, short: "Mié", label: "Miércoles" },
  { day: 4, short: "Jue", label: "Jueves" },
  { day: 5, short: "Vie", label: "Viernes" },
  { day: 6, short: "Sáb", label: "Sábado" },
  { day: 0, short: "Dom", label: "Domingo" },
];

/** Returns 0..6 (0=Sunday..6=Saturday) for a YYYY-MM-DD string. */
export function getDayOfWeek(isoDate: string): number {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return -1;
  return new Date(year, month - 1, day).getDay();
}

export function isWorkingDay(isoDate: string, workingDays?: number[] | null): boolean {
  if (!Array.isArray(workingDays) || workingDays.length === 0) return true;
  return workingDays.includes(getDayOfWeek(isoDate));
}

export function formatWorkingDaysSummary(workingDays?: number[] | null): string {
  const active = Array.isArray(workingDays) ? workingDays : [1, 2, 3, 4, 5, 6];
  return WEEKDAYS_ES.filter((w) => active.includes(w.day))
    .map((w) => w.short)
    .join(", ");
}

/** Converts HH:MM or HH:MM:SS to total minutes from midnight. */
export function timeToMinutes(timeStr: string): number {
  const parts = timeStr.split(":").map(Number);
  const hours = parts[0] || 0;
  const minutes = parts[1] || 0;
  return hours * 60 + minutes;
}

/** Converts total minutes from midnight to HH:MM:00. */
export function minutesToTime(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00`;
}

/** Formats HH:MM or HH:MM:SS into readable 12-hour format (e.g. 9:00 AM). */
export function formatTime12h(timeStr: string): string {
  const total = timeToMinutes(timeStr);
  const hours24 = Math.floor(total / 60);
  const minutes = total % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${hours12}:${String(minutes).padStart(2, "0")} ${period}`;
}

/** Formats a Date object into YYYY-MM-DD in local time. */
export function formatDateToISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Returns today's date in YYYY-MM-DD in local timezone. */
export function getLocalTodayISO(): string {
  return formatDateToISO(new Date());
}

/** Returns today + N days in YYYY-MM-DD. */
export function addDaysToISO(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  date.setDate(date.getDate() + days);
  return formatDateToISO(date);
}

/** Returns YYYY-MM-DD and minutes-from-midnight in the given IANA timezone. */
export function getNowInTimezone(timezone = "America/Bogota"): {
  isoDate: string;
  minutesOfDay: number;
  epochMs: number;
} {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const year = get("year");
  const month = get("month");
  const day = get("day");
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));

  return {
    isoDate: `${year}-${month}-${day}`,
    minutesOfDay: hour * 60 + minute,
    epochMs: now.getTime(),
  };
}

/** Computes difference in hours between a local (YYYY-MM-DD, HH:MM) slot and current time in studio timezone. */
export function getHoursUntilSlot(
  appointmentDate: string,
  startTime: string,
  timezone = "America/Bogota"
): number {
  const nowTz = getNowInTimezone(timezone);
  const [ny, nm, nd] = nowTz.isoDate.split("-").map(Number);
  const [ay, am, ad] = appointmentDate.split("-").map(Number);

  const nowUtcEquiv =
    Date.UTC(ny, (nm || 1) - 1, nd || 1) + nowTz.minutesOfDay * 60_000;
  const apptUtcEquiv =
    Date.UTC(ay, (am || 1) - 1, ad || 1) + timeToMinutes(startTime) * 60_000;

  return (apptUtcEquiv - nowUtcEquiv) / 3_600_000;
}

/** Formats YYYY-MM-DD into readable Spanish date (e.g. "Viernes, 27 de noviembre de 2026"). */
export function formatDateSpanish(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  const date = new Date(year, month - 1, day);
  return new Intl.DateTimeFormat("es-CO", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

/**
 * Calculates free booking slots in intervals (default 30 min) within working hours
 * (default 09:00 to 18:00), accounting for working days, full-day blocks,
 * partial hour-range blocks, min/max advance notice window (bypassed for admins),
 * total service duration, and existing non-cancelled appointments.
 */
export function computeAvailableSlots(params: {
  selectedDate: string; // YYYY-MM-DD
  totalDurationMinutes: number;
  busySlots: BusySlot[];
  blockedTimeSlots?: BusySlot[];
  workingDays?: number[];
  workStartTime?: string; // HH:MM:SS
  workEndTime?: string; // HH:MM:SS
  intervalMinutes?: number;
  isBlockedDate?: boolean;
  minNoticeHours?: number;
  maxAdvanceDays?: number;
  bypassNoticeLimits?: boolean;
  nowDate?: Date;
}): TimeSlotOption[] {
  const {
    selectedDate,
    totalDurationMinutes,
    busySlots,
    blockedTimeSlots = [],
    workingDays,
    workStartTime = "09:00:00",
    workEndTime = "18:00:00",
    intervalMinutes = 30,
    isBlockedDate = false,
    minNoticeHours = 2,
    maxAdvanceDays = 30,
    bypassNoticeLimits = false,
    nowDate = new Date(),
  } = params;

  if (
    isBlockedDate ||
    totalDurationMinutes <= 0 ||
    !isWorkingDay(selectedDate, workingDays)
  ) {
    return [];
  }

  const todayIso = formatDateToISO(nowDate);

  // Enforce max advance days for clients (admin bypasses)
  if (!bypassNoticeLimits) {
    if (selectedDate < todayIso) {
      return [];
    }
    const maxIso = addDaysToISO(todayIso, Math.max(1, maxAdvanceDays));
    if (selectedDate > maxIso) {
      return [];
    }
  }

  const workStart = timeToMinutes(workStartTime);
  const workEnd = timeToMinutes(workEndTime);
  const step = Math.max(15, intervalMinutes);

  const busyIntervals = [...busySlots, ...blockedTimeSlots].map((slot) => ({
    start: timeToMinutes(slot.start_time),
    end: timeToMinutes(slot.end_time),
  }));

  const [sy, sm, sd] = selectedDate.split("-").map(Number);
  const minAllowedMs = bypassNoticeLimits
    ? 0
    : nowDate.getTime() + Math.max(0, minNoticeHours) * 3_600_000;

  const available: TimeSlotOption[] = [];

  for (
    let candidateStart = workStart;
    candidateStart + totalDurationMinutes <= workEnd;
    candidateStart += step
  ) {
    if (!bypassNoticeLimits) {
      const slotDate = new Date(
        sy,
        (sm || 1) - 1,
        sd || 1,
        Math.floor(candidateStart / 60),
        candidateStart % 60,
        0,
        0
      );
      if (slotDate.getTime() < minAllowedMs) {
        continue;
      }
    }

    const candidateEnd = candidateStart + totalDurationMinutes;

    const overlaps = busyIntervals.some(
      (busy) => candidateStart < busy.end && candidateEnd > busy.start
    );

    if (!overlaps) {
      const startTime = minutesToTime(candidateStart);
      const endTime = minutesToTime(candidateEnd);
      available.push({
        startTime,
        endTime,
        startLabel: formatTime12h(startTime),
        endLabel: formatTime12h(endTime),
      });
    }
  }

  return available;
}
