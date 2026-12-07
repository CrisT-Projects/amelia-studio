"use client";

import { usePathname } from "next/navigation";
import { SEASONAL_INTENSITIES, SEASONAL_THEMES } from "@/lib/themes";
import { getNowInTimezone } from "@/lib/availability";
import type { SeasonalIntensity, SeasonalThemeId } from "@/lib/types";
import type { SeasonalEffectType, ThemeSeasonRule } from "@/lib/theme-studio";

interface SeasonalOverlayProps {
  seasonalTheme?: SeasonalThemeId | null;
  bannerText?: string | null;
  bannerEnabled?: boolean;
  bannerBg?: string | null;
  bannerTextColor?: string | null;
  intensity?: SeasonalIntensity | null;
  startDate?: string | null;
  endDate?: string | null;
  studioTimezone?: string;
  forceShow?: boolean;
  /** When defined (even null), Modular Theme Studio takes precedence over classic seasonal fields */
  modularSeason?: ThemeSeasonRule | null;
}

const FLOATING_POSITIONS = [
  { left: "5%", delay: "0s", duration: "13s", size: "text-sm", opacity: "opacity-30" },
  { left: "14%", delay: "3s", duration: "16s", size: "text-xs", opacity: "opacity-25" },
  { left: "24%", delay: "1.5s", duration: "14s", size: "text-base", opacity: "opacity-25" },
  { left: "35%", delay: "4s", duration: "17s", size: "text-xs", opacity: "opacity-30" },
  { left: "46%", delay: "2s", duration: "15s", size: "text-sm", opacity: "opacity-25" },
  { left: "56%", delay: "5s", duration: "14s", size: "text-base", opacity: "opacity-25" },
  { left: "66%", delay: "0.8s", duration: "16s", size: "text-xs", opacity: "opacity-30" },
  { left: "75%", delay: "2.6s", duration: "13.5s", size: "text-sm", opacity: "opacity-30" },
  { left: "84%", delay: "4.4s", duration: "15.5s", size: "text-xs", opacity: "opacity-25" },
  { left: "92%", delay: "1.1s", duration: "14.5s", size: "text-base", opacity: "opacity-25" },
  { left: "10%", delay: "6.2s", duration: "12.5s", size: "text-sm", opacity: "opacity-35" },
  { left: "30%", delay: "7s", duration: "13.5s", size: "text-xs", opacity: "opacity-30" },
  { left: "61%", delay: "5.8s", duration: "12.8s", size: "text-sm", opacity: "opacity-35" },
  { left: "88%", delay: "6.5s", duration: "13.2s", size: "text-xs", opacity: "opacity-30" },
];

const MODULAR_EFFECT_SYMBOLS: Record<SeasonalEffectType, [string, string, string]> = {
  none: ["✦", "✧", "✦"],
  snow: ["❄", "✦", "✧"],
  petals: ["✿", "❀", "♡"],
  sparkles: ["✦", "✶", "✧"],
  leaves: ["❦", "✦", "✧"],
};

export function isSeasonalScheduleActive(
  startDate?: string | null,
  endDate?: string | null,
  studioTimezone = "America/Bogota"
): boolean {
  if (!startDate && !endDate) return true;
  const todayISO = getNowInTimezone(studioTimezone).isoDate;
  if (startDate && todayISO < startDate) return false;
  if (endDate && todayISO > endDate) return false;
  return true;
}

export function SeasonalOverlay({
  seasonalTheme = "none",
  bannerText,
  bannerEnabled = true,
  bannerBg,
  bannerTextColor,
  intensity = "subtle",
  startDate,
  endDate,
  studioTimezone = "America/Bogota",
  forceShow = false,
  modularSeason,
}: SeasonalOverlayProps) {
  const pathname = usePathname();

  if (!forceShow && pathname?.startsWith("/admin")) return null;

  // Modular Theme Studio v2 seasonal mode
  if (modularSeason !== undefined) {
    if (!modularSeason) return null;
    const symbols =
      MODULAR_EFFECT_SYMBOLS[modularSeason.effect] ?? MODULAR_EFFECT_SYMBOLS.none;
    const count =
      modularSeason.effect === "none"
        ? 0
        : Math.max(
            0,
            Math.min(
              FLOATING_POSITIONS.length,
              Math.round((modularSeason.effectIntensity / 100) * FLOATING_POSITIONS.length)
            )
          );
    const activeParticles = FLOATING_POSITIONS.slice(0, count);
    const displayBanner = (modularSeason.bannerText || "").trim();

    return (
      <>
        {displayBanner && (
          <div
            style={{
              backgroundColor: "var(--primary)",
              color: "var(--primary-fg)",
            }}
            className="relative z-30 border-b border-accent/25 px-3 py-1.5 text-center text-[11px] sm:px-4 sm:text-xs font-medium tracking-wide"
          >
            <span className="inline-flex flex-wrap items-center justify-center gap-1.5 leading-snug">
              <span>{displayBanner}</span>
            </span>
          </div>
        )}

        {activeParticles.length > 0 && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-20 overflow-hidden select-none"
          >
            {activeParticles.map((item, idx) => (
              <span
                key={idx}
                style={{
                  left: item.left,
                  animationDelay: item.delay,
                  animationDuration: item.duration,
                }}
                className={`seasonal-particle absolute -top-6 text-accent ${item.size} ${
                  modularSeason.effectIntensity >= 70 ? "opacity-40" : item.opacity
                }`}
              >
                {symbols[idx % symbols.length]}
              </span>
            ))}
          </div>
        )}
      </>
    );
  }

  // Classic Seasonal Mode
  const themeId: SeasonalThemeId =
    seasonalTheme && seasonalTheme in SEASONAL_THEMES ? seasonalTheme : "none";

  if (themeId === "none") return null;
  if (!forceShow && !isSeasonalScheduleActive(startDate, endDate, studioTimezone)) {
    return null;
  }

  const meta = SEASONAL_THEMES[themeId];
  const displayBanner = (bannerText ?? "").trim() || meta.defaultBanner;
  const intensityKey: SeasonalIntensity =
    intensity && intensity in SEASONAL_INTENSITIES ? intensity : "subtle";
  const particleCount = SEASONAL_INTENSITIES[intensityKey].count;
  const activeParticles = FLOATING_POSITIONS.slice(0, particleCount);

  const customBg =
    bannerBg && /^#[0-9a-fA-F]{6}$/.test(bannerBg.trim()) ? bannerBg.trim() : null;
  const customText =
    bannerTextColor && /^#[0-9a-fA-F]{6}$/.test(bannerTextColor.trim())
      ? bannerTextColor.trim()
      : null;

  return (
    <>
      {bannerEnabled && displayBanner && (
        <div
          style={{
            backgroundColor: customBg ?? "var(--primary)",
            color: customText ?? "var(--primary-fg)",
          }}
          className="relative z-30 border-b border-accent/25 px-3 py-1.5 text-center text-[11px] sm:px-4 sm:text-xs font-medium tracking-wide"
        >
          <span className="inline-flex items-center justify-center gap-2">
            <span style={{ color: customText ? customText : "var(--accent)" }}>
              {meta.symbols[0]}
            </span>
            <span>{displayBanner}</span>
            <span style={{ color: customText ? customText : "var(--accent)" }}>
              {meta.symbols[1]}
            </span>
          </span>
        </div>
      )}

      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-20 overflow-hidden select-none"
      >
        {activeParticles.map((item, idx) => (
          <span
            key={idx}
            style={{
              left: item.left,
              animationDelay: item.delay,
              animationDuration: item.duration,
            }}
            className={`seasonal-particle absolute -top-6 text-accent ${item.size} ${
              intensityKey === "festive" ? "opacity-45" : item.opacity
            }`}
          >
            {meta.symbols[idx % meta.symbols.length]}
          </span>
        ))}
      </div>
    </>
  );
}
