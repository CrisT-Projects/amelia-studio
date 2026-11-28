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
  const [align, setAlign] = useState<"left" | "right">("left");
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

  function handleToggle() {
    if (!open && menuRef.current) {
      const rect = menuRef.current.getBoundingClientRect();
      const menuWidth = 216;
      const fitsRight = rect.left + menuWidth <= window.innerWidth - 12;
      const fitsLeft = rect.right - menuWidth >= 12;
      if (fitsRight) {
        setAlign("left");
      } else if (fitsLeft) {
        setAlign("right");
      } else {
        setAlign("left");
      }
    }
    setOpen((prev) => !prev);
  }

  const googleUrl = buildGoogleCalendarUrl(event);

  return (
    <div ref={menuRef} className="relative inline-block">
      <button
        type="button"
        onClick={handleToggle}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-accent/40 bg-accent/10 font-medium text-accent transition hover:bg-accent hover:text-accent-fg cursor-pointer ${
          compact ? "px-2.5 py-1.5 text-[11px]" : "px-3 py-2 text-xs"
        }`}
      >
        <CalendarPlus className="h-3.5 w-3.5 shrink-0" />
        <span>Añadir al calendario</span>
      </button>

      {open && (
        <div
          className={`absolute z-50 mt-1.5 w-52 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-accent/30 bg-surface p-1.5 shadow-xl ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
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
