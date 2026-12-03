import type { SeasonalThemeId, SiteSettings, ThemePresetId } from "./types";

export interface SeasonalThemeOption {
  id: SeasonalThemeId;
  name: string;
  badge: string;
  emoji: string;
  description: string;
  defaultBanner: string;
  symbols: [string, string, string];
}

export const SEASONAL_THEMES: Record<SeasonalThemeId, SeasonalThemeOption> = {
  none: {
    id: "none",
    name: "Sin temporada (Clásico)",
    badge: "Estándar",
    emoji: "✦",
    description: "Estilo limpio permanente de tu marca sin decoración de temporada.",
    defaultBanner: "",
    symbols: ["✦", "✧", "✦"],
  },
  christmas: {
    id: "christmas",
    name: "Navidad Boutique",
    badge: "Temporada",
    emoji: "❄️",
    description: "Copos minimalistas y destellos dorados en la paleta de tu estudio.",
    defaultBanner: "❄️ Felices Fiestas · Agenda tu cita navideña con anticipación ✦",
    symbols: ["❄", "✦", "✧"],
  },
  new_year: {
    id: "new_year",
    name: "Año Nuevo",
    badge: "Temporada",
    emoji: "✨",
    description: "Destellos festivos elegantes para recibir el nuevo año.",
    defaultBanner: "✨ Celebra el Nuevo Año con unas manos radiantes ✨",
    symbols: ["✦", "✶", "✧"],
  },
  valentine: {
    id: "valentine",
    name: "San Valentín",
    badge: "Temporada",
    emoji: "♡",
    description: "Detalles románticos y sutiles corazones en armonía con tu paleta.",
    defaultBanner: "♡ Mes del Amor · Diseños especiales de San Valentín disponibles ♡",
    symbols: ["♡", "✦", "♥"],
  },
  spring: {
    id: "spring",
    name: "Primavera Floral",
    badge: "Temporada",
    emoji: "✿",
    description: "Acentos florales suaves y luminosos respetando tus colores.",
    defaultBanner: "✿ Temporada Primavera · Nuevos tonos y diseños botánicos ✿",
    symbols: ["✿", "❀", "✦"],
  },
  mothers_day: {
    id: "mothers_day",
    name: "Día de la Madre",
    badge: "Temporada",
    emoji: "❀",
    description: "Edición especial de homenaje para consentir a mamá.",
    defaultBanner: "❀ Mes de Mamá · Regala o agenda una experiencia especial ❀",
    symbols: ["❀", "♡", "✦"],
  },
  halloween: {
    id: "halloween",
    name: "Otoño & Halloween Chic",
    badge: "Temporada",
    emoji: "☽",
    description: "Lunas y estrellas otoñales minimalistas dentro de tu misma paleta.",
    defaultBanner: "☽ Edición Otoño · Diseños exclusivos de temporada disponibles ✦",
    symbols: ["☽", "✦", "✧"],
  },
};

export interface ThemePalette {
  id: ThemePresetId;
  name: string;
  description: string;
  isDark: boolean;
  bg: string;
  surface: string;
  surfaceMuted: string;
  fg: string;
  mutedFg: string;
  primary: string;
  primaryFg: string;
  accent: string;
  border: string;
  swatches: [string, string, string];
}

export const THEME_PRESETS: Record<ThemePresetId, ThemePalette> = {
  champagne: {
    id: "champagne",
    name: "Champagne & Caramelo (AMELIA)",
    description: "Beige arena cálido con contrastes en caramelo tostado y tinta espresso, inspirado en el logo AMELIA.",
    isDark: false,
    bg: "#F6EFE7",
    surface: "#FFFDFB",
    surfaceMuted: "#EFE3D5",
    fg: "#1B1410",
    mutedFg: "#6F5B4C",
    primary: "#1C1410",
    primaryFg: "#FCF7F1",
    accent: "#A86434",
    border: "#DECBB6",
    swatches: ["#F6EFE7", "#A86434", "#1C1410"],
  },
  "rose-velvet": {
    id: "rose-velvet",
    name: "Rose Velvet",
    description: "Rosa empolvado delicado con acentos burdeos sofisticados.",
    isDark: false,
    bg: "#FCF5F6",
    surface: "#FFFFFF",
    surfaceMuted: "#F6E7EB",
    fg: "#2A141B",
    mutedFg: "#7A5B65",
    primary: "#541E30",
    primaryFg: "#FFF9FA",
    accent: "#C2758C",
    border: "#EAD4DB",
    swatches: ["#FCF5F6", "#541E30", "#C2758C"],
  },
  "sage-botanical": {
    id: "sage-botanical",
    name: "Sage Botanical",
    description: "Verde salvia sereno, lino natural y estilo spa orgánico.",
    isDark: false,
    bg: "#F3F5F1",
    surface: "#FFFFFF",
    surfaceMuted: "#E5ECE2",
    fg: "#1C2720",
    mutedFg: "#5B6B60",
    primary: "#23362B",
    primaryFg: "#F6F9F5",
    accent: "#6B8B71",
    border: "#D4DFD0",
    swatches: ["#F3F5F1", "#23362B", "#6B8B71"],
  },
  "espresso-cream": {
    id: "espresso-cream",
    name: "Espresso & Cream",
    description: "Crema avena con tonos cacao y bronce cálido.",
    isDark: false,
    bg: "#F7F2EC",
    surface: "#FFFDFB",
    surfaceMuted: "#ECE2D7",
    fg: "#261913",
    mutedFg: "#735D51",
    primary: "#3D261C",
    primaryFg: "#FAF4EE",
    accent: "#A86E4B",
    border: "#DFD1C2",
    swatches: ["#F7F2EC", "#3D261C", "#A86E4B"],
  },
  "noir-luxe": {
    id: "noir-luxe",
    name: "Noir Luxe",
    description: "Modo oscuro editorial con dorado champán de alta gama.",
    isDark: true,
    bg: "#121110",
    surface: "#1C1A18",
    surfaceMuted: "#262320",
    fg: "#F5EFE7",
    mutedFg: "#A89E92",
    primary: "#E5D3B8",
    primaryFg: "#141210",
    accent: "#C8A46B",
    border: "#332E29",
    swatches: ["#121110", "#E5D3B8", "#C8A46B"],
  },
};

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  id: 1,
  brand_name: "AMELIA",
  brand_tagline: "Nail Studio & Manicuría de Autor",
  logo_url: "/amelia-logo.jpg",
  theme_preset: "champagne",
  custom_primary: null,
  custom_accent: null,
  custom_background: null,
  currency_code: "COP",
  currency_locale: "es-CO",
  notification_email: "yosisgamarra@gmail.com",
  work_start_time: "09:00:00",
  work_end_time: "18:00:00",
  slot_interval_minutes: 30,
  working_days: [1, 2, 3, 4, 5, 6],
  reminder_enabled: true,
  reminder_hours_before: 24,
  studio_timezone: "America/Bogota",
  min_booking_notice_hours: 2,
  max_booking_advance_days: 30,
  service_sort_mode: "price_desc",
  saved_custom_themes: [],
  seasonal_theme: "none",
  seasonal_banner_text: "",
  updated_at: new Date().toISOString(),
};

function isHexColor(value: string | null | undefined): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

function getContrastColor(hex: string): string {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.6 ? "#171412" : "#FAF6F0";
}

export function resolveThemeVariables(
  settings: Partial<SiteSettings> | null | undefined
): Record<string, string> {
  const presetKey =
    settings?.theme_preset && settings.theme_preset in THEME_PRESETS
      ? settings.theme_preset
      : "champagne";
  const base = THEME_PRESETS[presetKey];

  const bg = isHexColor(settings?.custom_background)
    ? settings.custom_background
    : base.bg;
  const primary = isHexColor(settings?.custom_primary)
    ? settings.custom_primary
    : base.primary;
  const accent = isHexColor(settings?.custom_accent)
    ? settings.custom_accent
    : base.accent;
  const primaryFg = isHexColor(settings?.custom_primary)
    ? getContrastColor(primary)
    : base.primaryFg;
  const accentFg = getContrastColor(accent);

  return {
    "--bg": bg,
    "--surface": base.surface,
    "--surface-muted": base.surfaceMuted,
    "--fg": base.fg,
    "--muted-fg": base.mutedFg,
    "--primary": primary,
    "--primary-fg": primaryFg,
    "--accent": accent,
    "--accent-fg": accentFg,
    "--border": base.border,
  };
}

export const CURRENCY_OPTIONS = [
  { code: "COP", locale: "es-CO", label: "Peso Colombiano (COP $)" },
  { code: "USD", locale: "en-US", label: "Dólar Estadounidense (USD $)" },
  { code: "MXN", locale: "es-MX", label: "Peso Mexicano (MXN $)" },
  { code: "PEN", locale: "es-PE", label: "Sol Peruano (PEN S/)" },
  { code: "EUR", locale: "es-ES", label: "Euro (EUR €)" },
];

export function formatCurrency(
  amount: number,
  currencyCode = "COP",
  locale = "es-CO"
): string {
  try {
    const isZeroDecimal = currencyCode === "COP";
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currencyCode,
      minimumFractionDigits: isZeroDecimal ? 0 : 2,
      maximumFractionDigits: isZeroDecimal ? 0 : 2,
    }).format(amount);
  } catch {
    return `${currencyCode} ${amount.toLocaleString("es-CO")}`;
  }
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return `${hrs} h`;
  return `${hrs} h ${mins} min`;
}
