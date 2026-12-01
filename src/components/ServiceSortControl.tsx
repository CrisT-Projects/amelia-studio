"use client";

import { ArrowUpDown } from "lucide-react";
import { SERVICE_SORT_OPTIONS } from "@/lib/service-sort";
import type { ServiceSortMode } from "@/lib/types";

interface ServiceSortControlProps {
  value: ServiceSortMode;
  onChange: (next: ServiceSortMode) => void;
  className?: string;
}

export function ServiceSortControl({
  value,
  onChange,
  className = "",
}: ServiceSortControlProps) {
  return (
    <label
      className={`inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs text-muted-fg shadow-2xs ${className}`}
    >
      <ArrowUpDown className="h-3.5 w-3.5 text-accent shrink-0" />
      <span className="hidden sm:inline font-medium">Ordenar:</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as ServiceSortMode)}
        aria-label="Ordenar servicios"
        className="bg-transparent font-semibold text-fg focus:outline-none cursor-pointer pr-1"
      >
        {SERVICE_SORT_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </label>
  );
}
