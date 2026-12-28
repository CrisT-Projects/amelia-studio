"use client";

import type { ReactNode } from "react";
import { ChevronDown, ChevronsDownUp, ChevronsUpDown } from "lucide-react";

interface CollapsibleSectionProps {
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  badge?: ReactNode;
  headerRight?: ReactNode;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}

export function CollapsibleSection({
  title,
  subtitle,
  icon,
  badge,
  headerRight,
  open,
  onToggle,
  children,
  className = "",
  bodyClassName = "",
}: CollapsibleSectionProps) {
  return (
    <div
      className={`min-w-0 max-w-full overflow-hidden rounded-3xl border border-border bg-surface shadow-xs transition ${className}`}
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3.5 sm:px-5 sm:py-4">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer group"
        >
          {icon && (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl bg-accent/12 text-accent">
              {icon}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg sm:text-xl font-semibold text-fg leading-snug break-words group-hover:text-accent transition">
                {title}
              </h3>
              {badge}
            </div>
            {subtitle && (
              <p className="mt-0.5 text-xs text-muted-fg leading-snug break-words">
                {subtitle}
              </p>
            )}
          </div>
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border bg-bg/60 text-muted-fg transition group-hover:border-accent/50 group-hover:text-accent ${
              open ? "rotate-180" : ""
            }`}
          >
            <ChevronDown className="h-4 w-4 transition-transform duration-200" />
          </span>
        </button>

        {headerRight && (
          <div
            className="shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            {headerRight}
          </div>
        )}
      </div>

      {open && (
        <div
          className={`border-t border-border/65 px-4 py-4 sm:px-5 sm:py-5 min-w-0 max-w-full overflow-hidden ${bodyClassName}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

interface ExpandCollapseAllButtonProps {
  allExpanded: boolean;
  onToggle: () => void;
  className?: string;
}

export function ExpandCollapseAllButton({
  allExpanded,
  onToggle,
  className = "",
}: ExpandCollapseAllButtonProps) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`inline-flex items-center gap-1.5 rounded-full border border-accent/35 bg-surface px-3.5 py-2 text-xs font-semibold text-fg hover:border-accent hover:bg-accent/10 transition cursor-pointer shrink-0 ${className}`}
    >
      {allExpanded ? (
        <>
          <ChevronsDownUp className="h-3.5 w-3.5 text-accent" />
          Contraer todo
        </>
      ) : (
        <>
          <ChevronsUpDown className="h-3.5 w-3.5 text-accent" />
          Desplegar todo
        </>
      )}
    </button>
  );
}
