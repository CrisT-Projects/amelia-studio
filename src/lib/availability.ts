import type { BusySlot } from "./types";

export interface TimeSlotOption {
  startTime: string; // HH:MM:SS
  endTime: string; // HH:MM:SS
  startLabel: string; // e.g., 9:00 AM
  endLabel: string; // e.g., 10:30 AM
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

/** Returns today's date in YYYY-MM-DD in local timezone. */
export function getLocalTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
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
 * (default 09:00 to 18:00), accounting for total service duration and existing
 * non-cancelled appointments.
 */
export function computeAvailableSlots(params: {
  selectedDate: string; // YYYY-MM-DD
  totalDurationMinutes: number;
  busySlots: BusySlot[];
  workStartTime?: string; // HH:MM:SS
  workEndTime?: string; // HH:MM:SS
  intervalMinutes?: number;
  isBlockedDate?: boolean;
}): TimeSlotOption[] {
  const {
    selectedDate,
    totalDurationMinutes,
    busySlots,
    workStartTime = "09:00:00",
    workEndTime = "18:00:00",
    intervalMinutes = 30,
    isBlockedDate = false,
  } = params;

  if (isBlockedDate || totalDurationMinutes <= 0) {
    return [];
  }

  const workStart = timeToMinutes(workStartTime);
  const workEnd = timeToMinutes(workEndTime);
  const step = Math.max(15, intervalMinutes);

  const busyIntervals = busySlots.map((slot) => ({
    start: timeToMinutes(slot.start_time),
    end: timeToMinutes(slot.end_time),
  }));

  // Prevent booking times already in the past if booking for today
  const todayIso = getLocalTodayISO();
  let minAllowedMinute = workStart;
  if (selectedDate < todayIso) {
    return [];
  }
  if (selectedDate === todayIso) {
    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes() + 15;
    minAllowedMinute = Math.max(workStart, nowMinutes);
  }

  const available: TimeSlotOption[] = [];

  for (
    let candidateStart = workStart;
    candidateStart + totalDurationMinutes <= workEnd;
    candidateStart += step
  ) {
    if (candidateStart < minAllowedMinute) {
      continue;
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
