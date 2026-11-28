"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarPlus, Download, ExternalLink } from "lucide-react";
import {
  buildGoogleCalendarUrl,
  downloadAppointmentIcs,
  type CalendarEventInput,
} from "@/lib/calendar";

interface AddToCalendarButtonProps {
  event: CalendarEventInput;
  compact?: boolean;
}

export function AddToCalendarButton({
  event,
  compact = false,
}: AddToCalendarButtonProps) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutsideClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [open]);

  const googleUrl = buildGoogleCalendarUrl(event);

  return (
    <div ref={menuRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/10 font-medium text-accent transition hover:bg-accent hover:text-accent-fg cursor-pointer ${
          compact ? "px-2.5 py-1.5 text-[11px]" : "px-3 py-2 text-xs"
        }`}
      >
        <CalendarPlus className="h-3.5 w-3.5 shrink-0" />
        <span>Añadir al calendario</span>
      </button>

      {open && (
        <div className="absolute right-0 z-40 mt-1.5 w-52 overflow-hidden rounded-2xl border border-accent/30 bg-surface p-1.5 shadow-xl">
          <a
            href={googleUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-fg transition hover:bg-accent/10 hover:text-accent"
          >
            <span>Google Calendar</span>
            <ExternalLink className="h-3.5 w-3.5 opacity-70" />
          </a>
          <button
            type="button"
            onClick={() => {
              downloadAppointmentIcs(event);
              setOpen(false);
            }}
            className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-medium text-fg transition hover:bg-accent/10 hover:text-accent cursor-pointer"
          >
            <span>Apple / Outlook (.ics)</span>
            <Download className="h-3.5 w-3.5 opacity-70" />
          </button>
        </div>
      )}
    </div>
  );
}
