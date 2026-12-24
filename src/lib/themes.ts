import type {
  BorderRadiusStyle,
  FontPairingId,
  SeasonalIntensity,
  SeasonalThemeId,
  SiteSettings,
  ThemePresetId,
} from "./types";
import { mixHex, pickReadableTextColor } from "./color-utils";

export interface FontPairingOption {
  id: FontPairingId;
  name: string;
  subtitle: string;
  displayFont: string;
  sansFont: string;
  sampleLabel: string;
}

export const FONT_PAIRINGS: Record<FontPairingId, FontPairingOption> = {
  editorial: {
    id: "editorial",
    name: "Editorial Serif",
    subtitle: "Cormorant Garamond + Plus Jakarta Sans",
    displayFont: '"Cormorant Garamond", Georgia, "Times New Roman", serif',
    sansFont:
      '"Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, sans-serif',
    sampleLabel: "Elegancia clásica boutique",
  },
  minimal: {
    id: "minimal",
    name: "Minimal Sans",
    subtitle: "Plus Jakarta Sans + Inter",
    displayFont:
      '"Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, sans-serif',
    sansFont: '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
    sampleLabel: "Limpio, moderno y ligero",
  },
  modern_chic: {
    id: "modern_chic",
    name: "Moderno Chic",
    subtitle: "Playfair Display + DM Sans",
    displayFont: '"Playfair Display", Georgia, serif',
    sansFont: '"DM Sans", ui-sans-serif, system-ui, -apple-system, sans-serif',
    sampleLabel: "Alta moda y editorial",
  },
  soft_luxe: {
    id: "soft_luxe",
    name: "Soft Luxe",
    subtitle: "Prata + Montserrat",
    displayFont: '"Prata", Georgia, serif',
    sansFont:
      '"Montserrat", ui-sans-serif, system-ui, -apple-system, sans-serif',
    sampleLabel: "Sofisticación geométrica",
  },
};

export interface BorderRadiusOption {
  id: BorderRadiusStyle;
  name: string;
  description: string;
  cardRadius: string;
  buttonRadius: string;
  inputRadius: string;
}

export const BORDER_RADIUS_STYLES: Record<
  BorderRadiusStyle,
  BorderRadiusOption
> = {
  sharp: {
    id: "sharp",
    name: "Cuadrados",
    description: "Líneas rectas editoriales y minimalistas.",
    cardRadius: "6px",
    buttonRadius: "4px",
    inputRadius: "4px",
  },
  soft: {
    id: "soft",
    name: "Suaves / Redondeados",
    description: "Bordes curvos equilibrados (estilo boutique AMELIA).",
    cardRadius: "20px",
    buttonRadius: "12px",
    inputRadius: "12px",
  },
  pill: {
    id: "pill",
    name: "Píldora",
    description: "Tarjetas muy suaves y botones totalmente redondeados.",
    cardRadius: "28px",
    buttonRadius: "9999px",
    inputRadius: "18px",
  },
};

export const SEASONAL_INTENSITIES: Record<
  SeasonalIntensity,
  { id: SeasonalIntensity; name: string; description: string; count: number }
> = {
  subtle: {
    id: "subtle",
    name: "Sutil",
    description: "Destellos muy delicados en el fondo.",
    count: 4,
  },
  medium: {
    id: "medium",
    name: "Medio",
    description: "Balance elegante y perceptible.",
    count: 8,
  },
  festive: {
    id: "festive",
    name: "Festivo",
    description: "Celebración completa dentro de tu paleta.",
    count: 14,
  },
};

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
  custom_surface: null,
  custom_foreground: null,
  font_pairing: "editorial",
  border_radius: "soft",
  currency_code: "COP",
  currency_locale: "es-CO",
  notification_email: "",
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
  seasonal_intensity: "subtle",
  seasonal_start_date: null,
  seasonal_end_date: null,
  seasonal_banner_enabled: true,
  seasonal_banner_bg: null,
  seasonal_banner_text_color: null,
  theme_studio_config: null,
  payment_key: "",
  payment_key_label: "Llave de pago",
  payment_instructions: "",
  loyalty_config: null,
  updated_at: new Date().toISOString(),
};

function isHexColor(value: string | null | undefined): value is string {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim());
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
  const surface = isHexColor(settings?.custom_surface)
    ? settings.custom_surface
    : base.surface;
  const fg = isHexColor(settings?.custom_foreground)
    ? settings.custom_foreground
    : base.fg;
  const primary = isHexColor(settings?.custom_primary)
    ? settings.custom_primary
    : base.primary;
  const accent = isHexColor(settings?.custom_accent)
    ? settings.custom_accent
    : base.accent;

  const primaryFg = isHexColor(settings?.custom_primary)
    ? pickReadableTextColor(primary)
    : base.primaryFg;
  const accentFg = pickReadableTextColor(accent);

  const surfaceMuted = isHexColor(settings?.custom_surface) || isHexColor(settings?.custom_background)
    ? mixHex(bg, fg, 0.08)
    : base.surfaceMuted;

  const mutedFg = isHexColor(settings?.custom_foreground) || isHexColor(settings?.custom_background)
    ? mixHex(fg, bg, 0.36)
    : base.mutedFg;

  const border = isHexColor(settings?.custom_background) || isHexColor(settings?.custom_surface)
    ? mixHex(bg, fg, 0.16)
    : base.border;

  const fontKey: FontPairingId =
    settings?.font_pairing && settings.font_pairing in FONT_PAIRINGS
      ? settings.font_pairing
      : "editorial";
  const fonts = FONT_PAIRINGS[fontKey];

  const radiusKey: BorderRadiusStyle =
    settings?.border_radius && settings.border_radius in BORDER_RADIUS_STYLES
      ? settings.border_radius
      : "soft";
  const radius = BORDER_RADIUS_STYLES[radiusKey];

  return {
    "--bg": bg,
    "--surface": surface,
    "--surface-muted": surfaceMuted,
    "--fg": fg,
    "--muted-fg": mutedFg,
    "--primary": primary,
    "--primary-fg": primaryFg,
    "--accent": accent,
    "--accent-fg": accentFg,
    "--border": border,
    "--font-display-active": fonts.displayFont,
    "--font-sans-active": fonts.sansFont,
    "--ui-card-radius": radius.cardRadius,
    "--ui-btn-radius": radius.buttonRadius,
    "--ui-input-radius": radius.inputRadius,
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
