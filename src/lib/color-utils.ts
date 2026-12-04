/**
 * Color math, WCAG 2.1 contrast accessibility helpers, and client-side
 * logo palette extraction for the AMELIA Studio Branding Studio.
 */

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RGB | null {
  const clean = hex.trim().replace(/^#/, "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

export function mixHex(hexA: string, hexB: string, weightB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return hexA;
  const w = Math.max(0, Math.min(1, weightB));
  return rgbToHex(
    a.r * (1 - w) + b.r * w,
    a.g * (1 - w) + b.g * w,
    a.b * (1 - w) + b.b * w
  );
}

/**
 * Relative luminance per WCAG 2.1 specification.
 */
export function getRelativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * toLinear(rgb.r) +
    0.7152 * toLinear(rgb.g) +
    0.0722 * toLinear(rgb.b)
  );
}

/**
 * WCAG 2.1 contrast ratio between 1.0 and 21.0.
 */
export function getContrastRatio(hexA: string, hexB: string): number {
  const l1 = getRelativeLuminance(hexA);
  const l2 = getRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getContrastGrade(ratio: number): {
  level: "AAA" | "AA" | "AA-Large" | "FAIL";
  ok: boolean;
  label: string;
} {
  if (ratio >= 7) {
    return { level: "AAA", ok: true, label: "Excelente (AAA)" };
  }
  if (ratio >= 4.5) {
    return { level: "AA", ok: true, label: "Legible (AA)" };
  }
  if (ratio >= 3) {
    return {
      level: "AA-Large",
      ok: false,
      label: "Contraste justo (solo textos grandes)",
    };
  }
  return {
    level: "FAIL",
    ok: false,
    label: "Bajo contraste — difícil de leer",
  };
}

/**
 * Picks a guaranteed WCAG AA/AAA text color for a given background color.
 */
export function pickReadableTextColor(backgroundHex: string): string {
  const darkCandidate = "#1B1410";
  const lightCandidate = "#FAF6F0";
  const darkRatio = getContrastRatio(darkCandidate, backgroundHex);
  const lightRatio = getContrastRatio(lightCandidate, backgroundHex);
  return darkRatio >= lightRatio ? darkCandidate : lightCandidate;
}

export interface ExtractedBrandPalette {
  background: string;
  surface: string;
  primary: string;
  accent: string;
  foreground: string;
}

function rgbSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  if (max === 0) return 0;
  return (max - min) / max;
}

/**
 * Extracts a harmonious 5-color boutique palette directly from an image URL
 * using an offscreen HTML5 canvas (runs 100% client-side, zero external APIs).
 */
export async function extractPaletteFromImageUrl(
  imageUrl: string
): Promise<ExtractedBrandPalette> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas no disponible en este navegador."));
          return;
        }

        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        // Quantize colors into coarse 24-step buckets
        const buckets = new Map<
          string,
          { r: number; g: number; b: number; count: number }
        >();

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 180) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const qr = Math.round(r / 24) * 24;
          const qg = Math.round(g / 24) * 24;
          const qb = Math.round(b / 24) * 24;
          const key = `${qr},${qg},${qb}`;

          const existing = buckets.get(key);
          if (existing) {
            existing.r += r;
            existing.g += g;
            existing.b += b;
            existing.count += 1;
          } else {
            buckets.set(key, { r, g, b, count: 1 });
          }
        }

        const clusters = Array.from(buckets.values())
          .filter((c) => c.count >= 4)
          .map((c) => {
            const r = c.r / c.count;
            const g = c.g / c.count;
            const b = c.b / c.count;
            const hex = rgbToHex(r, g, b);
            const lum = getRelativeLuminance(hex);
            const sat = rgbSaturation(r, g, b);
            return { r, g, b, hex, lum, sat, count: c.count };
          })
          .sort((a, b) => b.count - a.count);

        if (clusters.length === 0) {
          reject(new Error("No se pudieron leer colores válidos del logo."));
          return;
        }

        // Lightest frequent tone -> soft boutique background
        const lightClusters = clusters
          .filter((c) => c.lum > 0.65)
          .sort((a, b) => b.count - a.count);

        // Darkest frequent tone -> primary & readable text
        const darkClusters = clusters
          .filter((c) => c.lum < 0.28)
          .sort((a, b) => b.count - a.count);

        // Most saturated mid-tone -> accent
        const accentClusters = clusters
          .filter((c) => c.lum >= 0.08 && c.lum <= 0.72 && c.sat >= 0.18)
          .sort((a, b) => b.sat * Math.sqrt(b.count) - a.sat * Math.sqrt(a.count));

        const rawAccent =
          accentClusters[0]?.hex ??
          clusters[Math.min(1, clusters.length - 1)].hex;

        const background = lightClusters[0]
          ? mixHex(lightClusters[0].hex, "#FFFDFB", 0.35)
          : mixHex(rawAccent, "#FAF7F3", 0.9);

        const surface = mixHex(background, "#FFFFFF", 0.78);

        const primary = darkClusters[0]
          ? darkClusters[0].hex
          : mixHex(rawAccent, "#171412", 0.72);

        const accent =
          getContrastRatio(rawAccent, background) >= 2.6
            ? rawAccent
            : mixHex(rawAccent, "#1B1410", 0.35);

        const foregroundCandidate = darkClusters[0]
          ? mixHex(darkClusters[0].hex, "#14110F", 0.35)
          : "#1B1410";

        const foreground =
          getContrastRatio(foregroundCandidate, background) >= 5.5
            ? foregroundCandidate
            : pickReadableTextColor(background);

        resolve({
          background,
          surface,
          primary,
          accent,
          foreground,
        });
      } catch (err) {
        reject(
          err instanceof Error
            ? err
            : new Error("Error procesando los colores de la imagen.")
        );
      }
    };

    img.onerror = () => {
      reject(
        new Error(
          "No se pudo cargar el logo para analizar colores. Verifica que sea una imagen válida."
        )
      );
    };

    img.src = imageUrl;
  });
}
