"use client";

import { usePathname } from "next/navigation";
import { SEASONAL_THEMES } from "@/lib/themes";
import type { SeasonalThemeId } from "@/lib/types";

interface SeasonalOverlayProps {
  seasonalTheme?: SeasonalThemeId | null;
  bannerText?: string | null;
  forceShow?: boolean;
}

const FLOATING_POSITIONS = [
  { left: "6%", delay: "0s", duration: "13s", size: "text-sm", opacity: "opacity-30" },
  { left: "18%", delay: "3s", duration: "16s", size: "text-xs", opacity: "opacity-25" },
  { left: "34%", delay: "1.5s", duration: "14s", size: "text-base", opacity: "opacity-25" },
  { left: "52%", delay: "4s", duration: "17s", size: "text-xs", opacity: "opacity-30" },
  { left: "68%", delay: "2s", duration: "15s", size: "text-sm", opacity: "opacity-25" },
  { left: "82%", delay: "5s", duration: "14s", size: "text-base", opacity: "opacity-25" },
  { left: "93%", delay: "0.8s", duration: "16s", size: "text-xs", opacity: "opacity-30" },
];

export function SeasonalOverlay({
  seasonalTheme = "none",
  bannerText,
  forceShow = false,
}: SeasonalOverlayProps) {
  const pathname = usePathname();

  const themeId: SeasonalThemeId =
    seasonalTheme && seasonalTheme in SEASONAL_THEMES ? seasonalTheme : "none";

  // Published strictly to client views (/, /login, /reservar, etc.) unless previewed
  if (themeId === "none") return null;
  if (!forceShow && pathname?.startsWith("/admin")) return null;

  const meta = SEASONAL_THEMES[themeId];
  const displayBanner = (bannerText ?? "").trim() || meta.defaultBanner;

  return (
    <>
      {/* Subtle Seasonal Ribbon respecting the active brand color palette */}
      {displayBanner && (
        <div className="relative z-30 border-b border-accent/25 bg-primary px-4 py-1.5 text-center text-[11px] sm:text-xs font-medium tracking-wide text-primary-fg">
          <span className="inline-flex items-center justify-center gap-2">
            <span className="text-accent">{meta.symbols[0]}</span>
            <span>{displayBanner}</span>
            <span className="text-accent">{meta.symbols[1]}</span>
          </span>
        </div>
      )}

      {/* Delicate Ambient Palette-Matched Seasonal Accents (zero pointer blocking) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-20 overflow-hidden select-none"
      >
        {FLOATING_POSITIONS.map((item, idx) => (
          <span
            key={idx}
            style={{
              left: item.left,
              animationDelay: item.delay,
              animationDuration: item.duration,
            }}
            className={`seasonal-particle absolute -top-6 text-accent ${item.size} ${item.opacity}`}
          >
            {meta.symbols[idx % meta.symbols.length]}
          </span>
        ))}
      </div>
    </>
  );
}
