import { formatCurrency, formatDuration } from "./themes";
import type { AppointmentAddon } from "./types";

export interface CalendarEventInput {
  id: string;
  brandName: string;
  appointmentDate: string; // YYYY-MM-DD
  startTime: string; // HH:MM or HH:MM:SS
  endTime: string; // HH:MM or HH:MM:SS
  mainServiceName: string;
  addons: AppointmentAddon[];
  totalDurationMinutes: number;
  totalPrice: number;
  currencyCode: string;
  currencyLocale: string;
  clientName?: string;
  clientEmail?: string;
  notes?: string;
  timezone?: string;
  perspective: "client" | "admin";
}

function toCompactDateTime(isoDate: string, timeStr: string): string {
  const cleanDate = isoDate.replaceAll("-", "");
  const [h = "00", m = "00", s = "00"] = timeStr.split(":");
  return `${cleanDate}T${h.padStart(2, "0")}${m.padStart(2, "0")}${s.padStart(2, "0")}`;
}

function buildTitleAndDescription(input: CalendarEventInput): {
  title: string;
  description: string;
} {
  const title =
    input.perspective === "admin"
      ? `Cita ${input.clientName || "Clienta"} · ${input.mainServiceName}`
      : `Cita en ${input.brandName} · ${input.mainServiceName}`;

  const addonsText =
    input.addons.length > 0
      ? input.addons
          .map((a) => (a.quantity > 1 ? `${a.name} × ${a.quantity}` : a.name))
          .join(", ")
      : "Ninguno";

  const lines = [
    `Estudio: ${input.brandName}`,
    ...(input.perspective === "admin" && input.clientName
      ? [
          `Clienta: ${input.clientName}${
            input.clientEmail ? ` (${input.clientEmail})` : ""
          }`,
        ]
      : []),
    `Servicio principal: ${input.mainServiceName}`,
    `Adicionales: ${addonsText}`,
    `Duración estimada: ${formatDuration(input.totalDurationMinutes)}`,
    `Total estimado: ${formatCurrency(
      input.totalPrice,
      input.currencyCode,
      input.currencyLocale
    )}`,
    ...(input.notes?.trim() ? [`Notas: ${input.notes.trim()}`] : []),
  ];

  return { title, description: lines.join("\n") };
}

/** Generates a 1-click Google Calendar event link. */
export function buildGoogleCalendarUrl(input: CalendarEventInput): string {
  const { title, description } = buildTitleAndDescription(input);
  const start = toCompactDateTime(input.appointmentDate, input.startTime);
  const end = toCompactDateTime(input.appointmentDate, input.endTime);
  const tz = input.timezone || "America/Bogota";

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${start}/${end}`,
    details: description,
    location: input.brandName,
    ctz: tz,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(text: string): string {
  return text
    .replaceAll("\\", "\\\\")
    .replaceAll("\n", "\\n")
    .replaceAll(",", "\\,")
    .replaceAll(";", "\\;");
}

/** Generates a valid RFC 5545 .ics calendar file string (works with Apple Calendar, Outlook, Google). */
export function buildIcsContent(input: CalendarEventInput): string {
  const { title, description } = buildTitleAndDescription(input);
  const start = toCompactDateTime(input.appointmentDate, input.startTime);
  const end = toCompactDateTime(input.appointmentDate, input.endTime);
  const tz = input.timezone || "America/Bogota";
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "Z");

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AMELIA Studio//Agenda//ES",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${input.id}@amelia-studio`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=${tz}:${start}`,
    `DTEND;TZID=${tz}:${end}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    `LOCATION:${escapeIcsText(input.brandName)}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT60M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(`Recordatorio: ${title}`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

/** Triggers a browser download of the appointment .ics file. */
export function downloadAppointmentIcs(input: CalendarEventInput): void {
  const ics = buildIcsContent(input);
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `cita-${input.appointmentDate}-${input.startTime.slice(0, 5).replace(":", "")}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
