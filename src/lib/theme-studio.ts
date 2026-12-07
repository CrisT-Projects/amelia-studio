import { z } from "zod";
import { getNowInTimezone } from "./availability";
import { mixHex, pickReadableTextColor } from "./color-utils";
import { isSafeLogoUrl } from "./validation";
import type { SiteSettings } from "./types";

// ============================================================================
// Modular Theme Studio v2 — Compatible with `amelia-tema.json` (schemaVersion: 1)
// ============================================================================

export type ThemeLayoutStyle = "organic" | "editorial" | "minimal" | "luxe";
export type LogoShape = "square" | "rounded" | "circle";
export type LetterSpacingMode = "tight" | "normal" | "wide";
export type LineHeightMode = "compact" | "normal" | "relaxed";
export type ButtonSizeMode = "sm" | "md" | "lg";
export type ShadowDepthMode = "none" | "soft" | "elevated";
export type CardPaddingMode = "compact" | "normal" | "spacious";
export type IconStyleMode = "outlined" | "filled";
export type HoverEffectMode = "none" | "subtle" | "lift";
export type FocusStyleMode = "ring" | "outline";

export type LandingSectionType =
  | "announcement"
  | "header"
  | "hero"
  | "services"
  | "addons"
  | "gallery"
  | "testimonials"
  | "hours"
  | "location"
  | "social"
  | "footer";

export type SeasonalEffectType = "none" | "snow" | "petals" | "sparkles" | "leaves";

export interface ThemeBrandConfig {
  name: string;
  tagline: string;
  logoUrl: string;
  logoShape: LogoShape;
  showTaglineInHeader: boolean;
  heroImageUrl: string;
}

export interface ThemeBaseColors {
  background: string;
  surface: string;
  text: string;
  primary: string;
  accent: string;
}

export interface ThemeSemanticOverrides {
  background: string | null;
  surface: string | null;
  surfaceMuted: string | null;
  textPrimary: string | null;
  textSecondary: string | null;
  primaryButtonBg: string | null;
  primaryButtonText: string | null;
  secondaryButtonBg: string | null;
  secondaryButtonText: string | null;
  headerBg: string | null;
  headerText: string | null;
  border: string | null;
  inputBg: string | null;
  inputBorder: string | null;
  focusRing: string | null;
  calendarActiveBg: string | null;
  calendarActiveText: string | null;
  footerBg: string | null;
  footerText: string | null;
}

export interface ThemeTypographyConfig {
  headingFont: string;
  bodyFont: string;
  baseSizePx: number;
  headingScale: number;
  headingWeight: number;
  bodyWeight: number;
  letterSpacing: LetterSpacingMode;
  lineHeight: LineHeightMode;
}

export interface ThemeComponentsConfig {
  buttonRadiusPx: number;
  cardRadiusPx: number;
  inputRadiusPx: number;
  buttonSize: ButtonSizeMode;
  borderWidthPx: number;
  shadowDepth: ShadowDepthMode;
  cardPadding: CardPaddingMode;
  iconStyle: IconStyleMode;
  hoverEffect: HoverEffectMode;
  focusStyle: FocusStyleMode;
}

export interface LandingSectionConfig {
  id: string;
  type: LandingSectionType;
  visible: boolean;
  variant: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  accentBadge: string;
}

export interface ThemeSeasonRule {
  id: string;
  name: string;
  enabled: boolean;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  repeatAnnually: boolean;
  priority: number;
  bannerText: string;
  bannerImageUrl: string;
  keepBasePalette?: boolean;
  palette: {
    primary: string;
    accent: string;
    background: string;
  };
  effect: SeasonalEffectType;
  effectIntensity: number; // 0-100
}

export interface GalleryItem {
  id: string;
  imageUrl: string;
  title: string;
  category: string;
}

export interface TestimonialItem {
  id: string;
  author: string;
  service: string;
  quote: string;
  rating: number;
}

export interface LocationDetails {
  address: string;
  city: string;
  neighborhood: string;
  mapsUrl: string;
  phone: string;
  note: string;
}

export interface SocialLinkItem {
  id: string;
  platform: "instagram" | "whatsapp" | "tiktok" | "facebook" | "web";
  label: string;
  handle: string;
  url: string;
}

export interface ThemeStudioContent {
  galleryItems: GalleryItem[];
  testimonials: TestimonialItem[];
  location: LocationDetails;
  socialLinks: SocialLinkItem[];
}

export interface ThemeStudioConfig {
  schemaVersion: 1;
  enabled: boolean;
  templateId: string;
  layoutStyle: ThemeLayoutStyle;
  brand: ThemeBrandConfig;
  colors: ThemeBaseColors;
  semanticOverrides: ThemeSemanticOverrides;
  typography: ThemeTypographyConfig;
  components: ThemeComponentsConfig;
  sections: LandingSectionConfig[];
  seasons: ThemeSeasonRule[];
  content: ThemeStudioContent;
  timezone: string;
}

// ============================================================================
// Supported Font Stacks (all loaded in layout.tsx Google Fonts)
// ============================================================================

export const HEADING_FONT_OPTIONS = [
  {
    id: "Lora",
    label: "Lora",
    stack: '"Lora", Georgia, "Times New Roman", serif',
    vibe: "Botánico y orgánico",
  },
  {
    id: "Cormorant Garamond",
    label: "Cormorant Garamond",
    stack: '"Cormorant Garamond", Georgia, "Times New Roman", serif',
    vibe: "Editorial clásico boutique",
  },
  {
    id: "Playfair Display",
    label: "Playfair Display",
    stack: '"Playfair Display", Georgia, serif',
    vibe: "Alta moda y sofisticado",
  },
  {
    id: "Prata",
    label: "Prata",
    stack: '"Prata", Georgia, serif',
    vibe: "Elegancia geométrica",
  },
  {
    id: "Plus Jakarta Sans",
    label: "Plus Jakarta Sans",
    stack: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    vibe: "Minimalista contemporáneo",
  },
] as const;

export const BODY_FONT_OPTIONS = [
  {
    id: "DM Sans",
    label: "DM Sans",
    stack: '"DM Sans", ui-sans-serif, system-ui, -apple-system, sans-serif',
    vibe: "Fresco, suave y muy legible",
  },
  {
    id: "Plus Jakarta Sans",
    label: "Plus Jakarta Sans",
    stack: '"Plus Jakarta Sans", ui-sans-serif, system-ui, -apple-system, sans-serif',
    vibe: "Limpio y moderno",
  },
  {
    id: "Inter",
    label: "Inter",
    stack: '"Inter", ui-sans-serif, system-ui, -apple-system, sans-serif',
    vibe: "Precisión neutral",
  },
  {
    id: "Montserrat",
    label: "Montserrat",
    stack: '"Montserrat", ui-sans-serif, system-ui, -apple-system, sans-serif',
    vibe: "Geométrico con presencia",
  },
] as const;

export function resolveFontStack(fontName: string, fallback: "serif" | "sans"): string {
  const clean = (fontName || "").trim().toLowerCase();
  const headingMatch = HEADING_FONT_OPTIONS.find(
    (f) => f.id.toLowerCase() === clean
  );
  if (headingMatch) return headingMatch.stack;
  const bodyMatch = BODY_FONT_OPTIONS.find((f) => f.id.toLowerCase() === clean);
  if (bodyMatch) return bodyMatch.stack;
  return fallback === "serif"
    ? '"Lora", Georgia, "Times New Roman", serif'
    : '"DM Sans", ui-sans-serif, system-ui, -apple-system, sans-serif';
}

// ============================================================================
// Section Variant Catalog (for Editor UI)
// ============================================================================

export const SECTION_META: Record<
  LandingSectionType,
  {
    label: string;
    description: string;
    variants: { id: string; label: string }[];
  }
> = {
  announcement: {
    label: "Cinta de anuncio",
    description: "Franja superior sutil para avisos o novedades.",
    variants: [
      { id: "subtle", label: "Sutil" },
      { id: "solid", label: "Sólida" },
    ],
  },
  header: {
    label: "Encabezado",
    description: "Logo, nombre del estudio y botón de acceso.",
    variants: [
      { id: "classic", label: "Clásico" },
      { id: "centered", label: "Centrado" },
    ],
  },
  hero: {
    label: "Portada principal (Hero)",
    description: "Titular de bienvenida, propuesta de valor y llamado a reservar.",
    variants: [
      { id: "split", label: "Dividido (con tarjeta visual)" },
      { id: "centered", label: "Centrado editorial" },
      { id: "minimal", label: "Minimalista compacto" },
    ],
  },
  services: {
    label: "Catálogo de servicios",
    description: "Servicios principales sincronizados en tiempo real desde tu panel.",
    variants: [
      { id: "list", label: "Lista elegante" },
      { id: "grid", label: "Cuadrícula de tarjetas" },
    ],
  },
  addons: {
    label: "Diseños y adicionales",
    description: "Complementos sincronizados automáticamente desde tu catálogo.",
    variants: [
      { id: "pills", label: "Píldoras suaves" },
      { id: "grid", label: "Tarjetas compactas" },
    ],
  },
  gallery: {
    label: "Galería de trabajos",
    description: "Muestra tus diseños reales o fotos del estudio.",
    variants: [
      { id: "masonry", label: "Editorial / Masonry" },
      { id: "grid", label: "Cuadrícula uniforme" },
    ],
  },
  testimonials: {
    label: "Reseñas de clientas",
    description: "Testimonios reales para transmitir confianza antes de agendar.",
    variants: [
      { id: "cards", label: "Tarjetas" },
      { id: "minimal", label: "Citas minimalistas" },
    ],
  },
  hours: {
    label: "Horarios de atención",
    description: "Se sincroniza automáticamente con tus días y horas configurados.",
    variants: [
      { id: "card", label: "Tarjeta destacada" },
      { id: "inline", label: "Franja horizontal" },
    ],
  },
  location: {
    label: "Ubicación y contacto",
    description: "Dirección del estudio, barrio, botón a Google Maps y contacto.",
    variants: [
      { id: "split", label: "Dividido con mapa" },
      { id: "card", label: "Tarjeta única" },
    ],
  },
  social: {
    label: "Redes sociales",
    description: "Accesos directos a Instagram, WhatsApp o TikTok.",
    variants: [
      { id: "buttons", label: "Botones interactivos" },
      { id: "minimal", label: "Enlaces minimalistas" },
    ],
  },
  footer: {
    label: "Pie de página",
    description: "Derechos de marca y enlace obligatorio a Política de privacidad.",
    variants: [
      { id: "columns", label: "Columnas" },
      { id: "simple", label: "Simple centrado" },
    ],
  },
};

// ============================================================================
// Default Presets (including exact Natural Spa from `amelia-tema.json`)
// ============================================================================

export const EMPTY_SEMANTIC_OVERRIDES: ThemeSemanticOverrides = {
  background: null,
  surface: null,
  surfaceMuted: null,
  textPrimary: null,
  textSecondary: null,
  primaryButtonBg: null,
  primaryButtonText: null,
  secondaryButtonBg: null,
  secondaryButtonText: null,
  headerBg: null,
  headerText: null,
  border: null,
  inputBg: null,
  inputBorder: null,
  focusRing: null,
  calendarActiveBg: null,
  calendarActiveText: null,
  footerBg: null,
  footerText: null,
};

export const DEFAULT_STUDIO_CONTENT: ThemeStudioContent = {
  galleryItems: [],
  testimonials: [
    {
      id: "rev-1",
      author: "Valentina M.",
      service: "Manicuría Semipermanente",
      quote:
        "El cuidado en cada detalle es increíble. Mis uñas duraron impecables más de tres semanas y el espacio es súper acogedor.",
      rating: 5,
    },
    {
      id: "rev-2",
      author: "Camila R.",
      service: "Press On & Nail Art",
      quote:
        "Me encantó poder reservar desde el celular en menos de un minuto. La puntualidad y el acabado superaron mis expectativas.",
      rating: 5,
    },
    {
      id: "rev-3",
      author: "Sofía G.",
      service: "Spa de Manos",
      quote:
        "Un momento de verdadera calma. Productos excelentes, diseños delicados y atención siempre cálida.",
      rating: 5,
    },
  ],
  location: {
    address: "Estudio privado con cita previa",
    city: "Colombia",
    neighborhood: "Te compartimos la ubicación exacta al confirmar tu reserva",
    mapsUrl: "",
    phone: "",
    note: "Atención personalizada uno a uno para dedicarte el tiempo que mereces.",
  },
  socialLinks: [
    {
      id: "soc-ig",
      platform: "instagram",
      label: "Instagram",
      handle: "@ameliastudio",
      url: "",
    },
  ],
};

export const DEFAULT_NATURAL_SPA_CONFIG: ThemeStudioConfig = {
  schemaVersion: 1,
  enabled: true,
  templateId: "natural-spa",
  layoutStyle: "organic",
  brand: {
    name: "AMELIA",
    tagline: "Agenda tu estilo, disfruta tu tiempo.",
    logoUrl: "/amelia-logo.jpg",
    logoShape: "square",
    showTaglineInHeader: true,
    heroImageUrl: "",
  },
  colors: {
    background: "#F2F4EE",
    surface: "#FCFDF9",
    text: "#1D2821",
    primary: "#355442",
    accent: "#8F7454",
  },
  semanticOverrides: { ...EMPTY_SEMANTIC_OVERRIDES },
  typography: {
    headingFont: "Lora",
    bodyFont: "DM Sans",
    baseSizePx: 15,
    headingScale: 1.32,
    headingWeight: 500,
    bodyWeight: 400,
    letterSpacing: "normal",
    lineHeight: "relaxed",
  },
  components: {
    buttonRadiusPx: 14,
    cardRadiusPx: 20,
    inputRadiusPx: 12,
    buttonSize: "md",
    borderWidthPx: 1,
    shadowDepth: "soft",
    cardPadding: "spacious",
    iconStyle: "outlined",
    hoverEffect: "subtle",
    focusStyle: "ring",
  },
  sections: [
    {
      id: "sec-announcement",
      type: "announcement",
      visible: true,
      variant: "subtle",
      title: "Agenda abierta · Reserva en línea sin esperas",
      subtitle: "",
      ctaLabel: "",
      accentBadge: "Nuevo",
    },
    {
      id: "sec-header",
      type: "header",
      visible: true,
      variant: "classic",
      title: "AMELIA",
      subtitle: "Agenda tu estilo, disfruta tu tiempo.",
      ctaLabel: "Inicia sesión para reservar",
      accentBadge: "",
    },
    {
      id: "sec-hero",
      type: "hero",
      visible: true,
      variant: "split",
      title: "Elegancia en cada detalle, tu cita en segundos.",
      subtitle:
        "Explora nuestro catálogo de manicuría y diseños personalizados, elige el horario libre perfecto para ti y gestiona tus reservas desde cualquier dispositivo.",
      ctaLabel: "Reservar ahora",
      accentBadge: "Confirmación al instante",
    },
    {
      id: "sec-services",
      type: "services",
      visible: true,
      variant: "list",
      title: "Nuestros Servicios",
      subtitle: "Precios y duraciones actualizados en tiempo real.",
      ctaLabel: "Agendar",
      accentBadge: "Catálogo en tiempo real",
    },
    {
      id: "sec-addons",
      type: "addons",
      visible: true,
      variant: "pills",
      title: "Diseños y Adicionales",
      subtitle: "Personaliza tu cita con detalles artesanales.",
      ctaLabel: "",
      accentBadge: "Complementos",
    },
    {
      id: "sec-gallery",
      type: "gallery",
      visible: true,
      variant: "masonry",
      title: "Galería de trabajos",
      subtitle: "Inspiración real creada en AMELIA Studio.",
      ctaLabel: "",
      accentBadge: "Portafolio",
    },
    {
      id: "sec-testimonials",
      type: "testimonials",
      visible: true,
      variant: "cards",
      title: "Lo que dicen nuestras clientas",
      subtitle: "Experiencias compartidas después de cada visita.",
      ctaLabel: "",
      accentBadge: "Reseñas",
    },
    {
      id: "sec-hours",
      type: "hours",
      visible: true,
      variant: "card",
      title: "Horarios de atención",
      subtitle: "",
      ctaLabel: "Ver disponibilidad",
      accentBadge: "Agenda abierta",
    },
    {
      id: "sec-location",
      type: "location",
      visible: false,
      variant: "split",
      title: "Ubicación y contacto",
      subtitle: "Visítanos en nuestro estudio boutique con cita previa.",
      ctaLabel: "Cómo llegar",
      accentBadge: "Estudio",
    },
    {
      id: "sec-social",
      type: "social",
      visible: false,
      variant: "buttons",
      title: "Síguenos en redes",
      subtitle: "Descubre diseños de temporada y disponibilidad express.",
      ctaLabel: "@ameliastudio",
      accentBadge: "Comunidad",
    },
    {
      id: "sec-footer",
      type: "footer",
      visible: true,
      variant: "columns",
      title: "",
      subtitle: "Política de privacidad",
      ctaLabel: "",
      accentBadge: "",
    },
  ],
  seasons: [
    {
      id: "season-navidad",
      name: "Navidad AMELIA",
      enabled: true,
      startDate: "2026-12-01",
      endDate: "2027-01-08",
      repeatAnnually: true,
      priority: 20,
      bannerText: "❄️ Felices Fiestas · Agenda tu cita navideña con anticipación ✦",
      bannerImageUrl: "",
      keepBasePalette: false,
      palette: {
        primary: "#8A2020",
        accent: "#BD8055",
        background: "#F6EFE7",
      },
      effect: "snow",
      effectIntensity: 55,
    },
    {
      id: "season-san-valentin",
      name: "San Valentín",
      enabled: false,
      startDate: "2026-02-01",
      endDate: "2026-02-18",
      repeatAnnually: true,
      priority: 15,
      bannerText: "✦ Mes del Amor · Diseños románticos y acabados en rosa perlado",
      bannerImageUrl: "",
      keepBasePalette: false,
      palette: {
        primary: "#9E3554",
        accent: "#D98A9C",
        background: "#FDF5F6",
      },
      effect: "petals",
      effectIntensity: 45,
    },
  ],
  content: DEFAULT_STUDIO_CONTENT,
  timezone: "America/Bogota",
};

export interface ModularTemplatePreset {
  id: string;
  name: string;
  description: string;
  layoutStyle: ThemeLayoutStyle;
  colors: ThemeBaseColors;
  typography: Partial<ThemeTypographyConfig>;
  components: Partial<ThemeComponentsConfig>;
}

export const MODULAR_TEMPLATE_PRESETS: ModularTemplatePreset[] = [
  {
    id: "natural-spa",
    name: "Natural Spa",
    description: "Verde bosque, lino orgánico, tierra cálida y tipografía Lora + DM Sans.",
    layoutStyle: "organic",
    colors: {
      background: "#F2F4EE",
      surface: "#FCFDF9",
      text: "#1D2821",
      primary: "#355442",
      accent: "#8F7454",
    },
    typography: {
      headingFont: "Lora",
      bodyFont: "DM Sans",
      baseSizePx: 15,
      headingScale: 1.32,
      headingWeight: 500,
    },
    components: {
      buttonRadiusPx: 14,
      cardRadiusPx: 20,
      inputRadiusPx: 12,
      shadowDepth: "soft",
      cardPadding: "spacious",
    },
  },
  {
    id: "champagne-editorial",
    name: "Champagne AMELIA",
    description: "Arena cálida, caramelo tostado y espresso editorial clásico.",
    layoutStyle: "editorial",
    colors: {
      background: "#F6EFE7",
      surface: "#FFFDFB",
      text: "#1B1410",
      primary: "#1C1410",
      accent: "#A86434",
    },
    typography: {
      headingFont: "Cormorant Garamond",
      bodyFont: "Plus Jakarta Sans",
      baseSizePx: 15,
      headingScale: 1.35,
      headingWeight: 600,
    },
    components: {
      buttonRadiusPx: 12,
      cardRadiusPx: 20,
      inputRadiusPx: 12,
      shadowDepth: "soft",
      cardPadding: "normal",
    },
  },
  {
    id: "rose-velvet",
    name: "Rose Velvet",
    description: "Rosa empolvado suave con acentos burdeos y curvas delicadas.",
    layoutStyle: "organic",
    colors: {
      background: "#FCF5F6",
      surface: "#FFFFFF",
      text: "#2A141B",
      primary: "#541E30",
      accent: "#C2758C",
    },
    typography: {
      headingFont: "Playfair Display",
      bodyFont: "DM Sans",
      baseSizePx: 15,
      headingScale: 1.3,
      headingWeight: 500,
    },
    components: {
      buttonRadiusPx: 999,
      cardRadiusPx: 24,
      inputRadiusPx: 14,
      shadowDepth: "soft",
      cardPadding: "spacious",
    },
  },
  {
    id: "noir-luxe",
    name: "Noir Luxe",
    description: "Oscuro editorial con dorado champán de alta gama.",
    layoutStyle: "luxe",
    colors: {
      background: "#121110",
      surface: "#1C1A18",
      text: "#F5EFE7",
      primary: "#E5D3B8",
      accent: "#C8A46B",
    },
    typography: {
      headingFont: "Prata",
      bodyFont: "Montserrat",
      baseSizePx: 15,
      headingScale: 1.32,
      headingWeight: 500,
    },
    components: {
      buttonRadiusPx: 8,
      cardRadiusPx: 16,
      inputRadiusPx: 10,
      shadowDepth: "elevated",
      cardPadding: "normal",
    },
  },
];

// ============================================================================
// Validation & Sanitization (for DB persistence and `amelia-tema.json` import)
// ============================================================================

const hexRegex = /^#[0-9a-fA-F]{6}$/;

function cleanHex(value: unknown, fallback: string): string {
  if (typeof value === "string" && hexRegex.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return fallback;
}

function cleanNullableHex(value: unknown): string | null {
  if (typeof value === "string" && hexRegex.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return null;
}

function cleanAssetUrl(value: unknown, fallback = ""): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  // Sanitize temporary prototype builder URLs (e.g. `/__l5e/assets-v1/...`)
  if (trimmed.startsWith("/__l5e/") || trimmed.includes("/__l5e/")) {
    return fallback;
  }
  if (isSafeLogoUrl(trimmed)) return trimmed;
  return fallback;
}

function cleanExternalUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 500) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function cleanString(value: unknown, maxLen: number, fallback = ""): string {
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, maxLen);
}

const VALID_SECTION_TYPES = new Set<LandingSectionType>([
  "announcement",
  "header",
  "hero",
  "services",
  "addons",
  "gallery",
  "testimonials",
  "hours",
  "location",
  "social",
  "footer",
]);

const VALID_EFFECTS = new Set<SeasonalEffectType>([
  "none",
  "snow",
  "petals",
  "sparkles",
  "leaves",
]);

export const themeStudioPayloadSchema = z.object({
  schemaVersion: z.literal(1).optional().default(1),
  enabled: z.boolean().optional().default(true),
  templateId: z.string().max(60).optional(),
  layoutStyle: z.enum(["organic", "editorial", "minimal", "luxe"]).optional(),
  brand: z.record(z.string(), z.unknown()).optional(),
  colors: z.record(z.string(), z.unknown()).optional(),
  semanticOverrides: z.record(z.string(), z.unknown()).optional(),
  typography: z.record(z.string(), z.unknown()).optional(),
  components: z.record(z.string(), z.unknown()).optional(),
  sections: z.array(z.record(z.string(), z.unknown())).max(20).optional(),
  seasons: z.array(z.record(z.string(), z.unknown())).max(15).optional(),
  content: z.record(z.string(), z.unknown()).optional(),
  timezone: z.string().max(60).optional(),
});

/**
 * Normalizes and sanitizes any raw JSON (either from DB or an uploaded
 * `amelia-tema.json` file) into a guaranteed valid `ThemeStudioConfig`.
 */
export function sanitizeThemeStudioConfig(
  raw: unknown,
  fallbackSettings?: Partial<SiteSettings> | null
): ThemeStudioConfig {
  const obj =
    raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};

  const def = DEFAULT_NATURAL_SPA_CONFIG;
  const rawBrand =
    obj.brand && typeof obj.brand === "object"
      ? (obj.brand as Record<string, unknown>)
      : {};
  const rawColors =
    obj.colors && typeof obj.colors === "object"
      ? (obj.colors as Record<string, unknown>)
      : {};
  const rawOverrides =
    obj.semanticOverrides && typeof obj.semanticOverrides === "object"
      ? (obj.semanticOverrides as Record<string, unknown>)
      : {};
  const rawTypo =
    obj.typography && typeof obj.typography === "object"
      ? (obj.typography as Record<string, unknown>)
      : {};
  const rawComp =
    obj.components && typeof obj.components === "object"
      ? (obj.components as Record<string, unknown>)
      : {};
  const rawContent =
    obj.content && typeof obj.content === "object"
      ? (obj.content as Record<string, unknown>)
      : {};

  const fallbackLogo =
    fallbackSettings?.logo_url && isSafeLogoUrl(fallbackSettings.logo_url)
      ? fallbackSettings.logo_url
      : def.brand.logoUrl;

  const layoutStyle: ThemeLayoutStyle =
    obj.layoutStyle === "organic" ||
    obj.layoutStyle === "editorial" ||
    obj.layoutStyle === "minimal" ||
    obj.layoutStyle === "luxe"
      ? obj.layoutStyle
      : def.layoutStyle;

  const logoShape: LogoShape =
    rawBrand.logoShape === "square" ||
    rawBrand.logoShape === "rounded" ||
    rawBrand.logoShape === "circle"
      ? rawBrand.logoShape
      : def.brand.logoShape;

  const brand: ThemeBrandConfig = {
    name: cleanString(
      rawBrand.name,
      60,
      fallbackSettings?.brand_name || def.brand.name
    ),
    tagline: cleanString(
      rawBrand.tagline,
      140,
      fallbackSettings?.brand_tagline || def.brand.tagline
    ),
    logoUrl: cleanAssetUrl(rawBrand.logoUrl, fallbackLogo),
    logoShape,
    showTaglineInHeader:
      typeof rawBrand.showTaglineInHeader === "boolean"
        ? rawBrand.showTaglineInHeader
        : def.brand.showTaglineInHeader,
    heroImageUrl: cleanAssetUrl(rawBrand.heroImageUrl, ""),
  };

  const colors: ThemeBaseColors = {
    background: cleanHex(rawColors.background, def.colors.background),
    surface: cleanHex(rawColors.surface, def.colors.surface),
    text: cleanHex(rawColors.text, def.colors.text),
    primary: cleanHex(rawColors.primary, def.colors.primary),
    accent: cleanHex(rawColors.accent, def.colors.accent),
  };

  const semanticOverrides: ThemeSemanticOverrides = {
    background: cleanNullableHex(rawOverrides.background),
    surface: cleanNullableHex(rawOverrides.surface),
    surfaceMuted: cleanNullableHex(rawOverrides.surfaceMuted),
    textPrimary: cleanNullableHex(rawOverrides.textPrimary),
    textSecondary: cleanNullableHex(rawOverrides.textSecondary),
    primaryButtonBg: cleanNullableHex(rawOverrides.primaryButtonBg),
    primaryButtonText: cleanNullableHex(rawOverrides.primaryButtonText),
    secondaryButtonBg: cleanNullableHex(rawOverrides.secondaryButtonBg),
    secondaryButtonText: cleanNullableHex(rawOverrides.secondaryButtonText),
    headerBg: cleanNullableHex(rawOverrides.headerBg),
    headerText: cleanNullableHex(rawOverrides.headerText),
    border: cleanNullableHex(rawOverrides.border),
    inputBg: cleanNullableHex(rawOverrides.inputBg),
    inputBorder: cleanNullableHex(rawOverrides.inputBorder),
    focusRing: cleanNullableHex(rawOverrides.focusRing),
    calendarActiveBg: cleanNullableHex(rawOverrides.calendarActiveBg),
    calendarActiveText: cleanNullableHex(rawOverrides.calendarActiveText),
    footerBg: cleanNullableHex(rawOverrides.footerBg),
    footerText: cleanNullableHex(rawOverrides.footerText),
  };

  const typography: ThemeTypographyConfig = {
    headingFont: cleanString(rawTypo.headingFont, 60, def.typography.headingFont),
    bodyFont: cleanString(rawTypo.bodyFont, 60, def.typography.bodyFont),
    baseSizePx: clampNumber(rawTypo.baseSizePx, 13, 18, def.typography.baseSizePx),
    headingScale: clampNumber(
      rawTypo.headingScale,
      1.1,
      1.6,
      def.typography.headingScale
    ),
    headingWeight: clampNumber(
      rawTypo.headingWeight,
      400,
      700,
      def.typography.headingWeight
    ),
    bodyWeight: clampNumber(rawTypo.bodyWeight, 400, 600, def.typography.bodyWeight),
    letterSpacing:
      rawTypo.letterSpacing === "tight" ||
      rawTypo.letterSpacing === "normal" ||
      rawTypo.letterSpacing === "wide"
        ? rawTypo.letterSpacing
        : def.typography.letterSpacing,
    lineHeight:
      rawTypo.lineHeight === "compact" ||
      rawTypo.lineHeight === "normal" ||
      rawTypo.lineHeight === "relaxed"
        ? rawTypo.lineHeight
        : def.typography.lineHeight,
  };

  const components: ThemeComponentsConfig = {
    buttonRadiusPx: clampNumber(
      rawComp.buttonRadiusPx,
      0,
      999,
      def.components.buttonRadiusPx
    ),
    cardRadiusPx: clampNumber(
      rawComp.cardRadiusPx,
      0,
      36,
      def.components.cardRadiusPx
    ),
    inputRadiusPx: clampNumber(
      rawComp.inputRadiusPx,
      0,
      28,
      def.components.inputRadiusPx
    ),
    buttonSize:
      rawComp.buttonSize === "sm" ||
      rawComp.buttonSize === "md" ||
      rawComp.buttonSize === "lg"
        ? rawComp.buttonSize
        : def.components.buttonSize,
    borderWidthPx: clampNumber(
      rawComp.borderWidthPx,
      0,
      3,
      def.components.borderWidthPx
    ),
    shadowDepth:
      rawComp.shadowDepth === "none" ||
      rawComp.shadowDepth === "soft" ||
      rawComp.shadowDepth === "elevated"
        ? rawComp.shadowDepth
        : def.components.shadowDepth,
    cardPadding:
      rawComp.cardPadding === "compact" ||
      rawComp.cardPadding === "normal" ||
      rawComp.cardPadding === "spacious"
        ? rawComp.cardPadding
        : def.components.cardPadding,
    iconStyle:
      rawComp.iconStyle === "outlined" || rawComp.iconStyle === "filled"
        ? rawComp.iconStyle
        : def.components.iconStyle,
    hoverEffect:
      rawComp.hoverEffect === "none" ||
      rawComp.hoverEffect === "subtle" ||
      rawComp.hoverEffect === "lift"
        ? rawComp.hoverEffect
        : def.components.hoverEffect,
    focusStyle:
      rawComp.focusStyle === "ring" || rawComp.focusStyle === "outline"
        ? rawComp.focusStyle
        : def.components.focusStyle,
  };

  // Sections
  const rawSections = Array.isArray(obj.sections) ? obj.sections : [];
  const seenTypes = new Set<LandingSectionType>();
  const sections: LandingSectionConfig[] = [];

  for (const item of rawSections) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    const type = s.type as LandingSectionType;
    if (!VALID_SECTION_TYPES.has(type) || seenTypes.has(type)) continue;
    seenTypes.add(type);
    const defaultMatch = def.sections.find((d) => d.type === type);
    sections.push({
      id: cleanString(s.id, 60, defaultMatch?.id || `sec-${type}`),
      type,
      visible: typeof s.visible === "boolean" ? s.visible : true,
      variant: cleanString(s.variant, 30, defaultMatch?.variant || "default"),
      title: cleanString(s.title, 180, defaultMatch?.title || ""),
      subtitle: cleanString(s.subtitle, 400, defaultMatch?.subtitle || ""),
      ctaLabel: cleanString(s.ctaLabel, 60, defaultMatch?.ctaLabel || ""),
      accentBadge: cleanString(s.accentBadge, 80, defaultMatch?.accentBadge || ""),
    });
  }

  // Ensure every default section exists (append missing ones as hidden if user imported partial JSON)
  if (sections.length === 0) {
    sections.push(...def.sections.map((s) => ({ ...s })));
  } else {
    for (const d of def.sections) {
      if (!seenTypes.has(d.type)) {
        sections.push({ ...d, visible: false });
      }
    }
  }

  // Seasons
  const rawSeasons = Array.isArray(obj.seasons) ? obj.seasons : def.seasons;
  const seasons: ThemeSeasonRule[] = [];
  for (let i = 0; i < Math.min(rawSeasons.length, 15); i++) {
    const item = rawSeasons[i];
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const rawPal =
      r.palette && typeof r.palette === "object"
        ? (r.palette as Record<string, unknown>)
        : {};
    const effect = VALID_EFFECTS.has(r.effect as SeasonalEffectType)
      ? (r.effect as SeasonalEffectType)
      : "none";
    const startDate =
      typeof r.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.startDate)
        ? r.startDate
        : "2026-12-01";
    const endDate =
      typeof r.endDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.endDate)
        ? r.endDate
        : "2026-12-31";
    seasons.push({
      id: cleanString(r.id, 60, `season-${i + 1}`),
      name: cleanString(r.name, 80, `Temporada ${i + 1}`),
      enabled: typeof r.enabled === "boolean" ? r.enabled : false,
      startDate,
      endDate,
      repeatAnnually:
        typeof r.repeatAnnually === "boolean" ? r.repeatAnnually : true,
      priority: clampNumber(r.priority, 1, 100, 10),
      bannerText: cleanString(r.bannerText, 200, ""),
      bannerImageUrl: cleanAssetUrl(r.bannerImageUrl, ""),
      keepBasePalette:
        typeof r.keepBasePalette === "boolean" ? r.keepBasePalette : false,
      palette: {
        primary: cleanHex(rawPal.primary, colors.primary),
        accent: cleanHex(rawPal.accent, colors.accent),
        background: cleanHex(rawPal.background, colors.background),
      },
      effect,
      effectIntensity: clampNumber(r.effectIntensity, 0, 100, 45),
    });
  }

  // Content (gallery, testimonials, location, social)
  const rawGallery = Array.isArray(rawContent.galleryItems)
    ? rawContent.galleryItems
    : def.content.galleryItems;
  const galleryItems: GalleryItem[] = [];
  for (let i = 0; i < Math.min(rawGallery.length, 24); i++) {
    const g = rawGallery[i] as Record<string, unknown>;
    const imgUrl = cleanAssetUrl(g?.imageUrl, "");
    if (!imgUrl) continue;
    galleryItems.push({
      id: cleanString(g?.id, 60, `gal-${i + 1}`),
      imageUrl: imgUrl,
      title: cleanString(g?.title, 80, "Diseño AMELIA"),
      category: cleanString(g?.category, 40, "Nail Art"),
    });
  }

  const rawTestimonials = Array.isArray(rawContent.testimonials)
    ? rawContent.testimonials
    : def.content.testimonials;
  const testimonials: TestimonialItem[] = [];
  for (let i = 0; i < Math.min(rawTestimonials.length, 12); i++) {
    const t = rawTestimonials[i] as Record<string, unknown>;
    const quote = cleanString(t?.quote, 320, "");
    if (!quote) continue;
    testimonials.push({
      id: cleanString(t?.id, 60, `rev-${i + 1}`),
      author: cleanString(t?.author, 60, "Clienta AMELIA"),
      service: cleanString(t?.service, 80, "Manicuría"),
      quote,
      rating: clampNumber(t?.rating, 1, 5, 5),
    });
  }

  const rawLoc =
    rawContent.location && typeof rawContent.location === "object"
      ? (rawContent.location as Record<string, unknown>)
      : {};
  const location: LocationDetails = {
    address: cleanString(rawLoc.address, 160, def.content.location.address),
    city: cleanString(rawLoc.city, 80, def.content.location.city),
    neighborhood: cleanString(
      rawLoc.neighborhood,
      160,
      def.content.location.neighborhood
    ),
    mapsUrl: cleanExternalUrl(rawLoc.mapsUrl),
    phone: cleanString(rawLoc.phone, 40, def.content.location.phone),
    note: cleanString(rawLoc.note, 220, def.content.location.note),
  };

  const rawSocials = Array.isArray(rawContent.socialLinks)
    ? rawContent.socialLinks
    : def.content.socialLinks;
  const socialLinks: SocialLinkItem[] = [];
  const validPlatforms = new Set(["instagram", "whatsapp", "tiktok", "facebook", "web"]);
  for (let i = 0; i < Math.min(rawSocials.length, 8); i++) {
    const s = rawSocials[i] as Record<string, unknown>;
    const platform = validPlatforms.has(String(s?.platform))
      ? (s.platform as SocialLinkItem["platform"])
      : "instagram";
    socialLinks.push({
      id: cleanString(s?.id, 60, `soc-${i + 1}`),
      platform,
      label: cleanString(s?.label, 40, "Instagram"),
      handle: cleanString(s?.handle, 60, "@ameliastudio"),
      url: cleanExternalUrl(s?.url),
    });
  }

  return {
    schemaVersion: 1,
    enabled: typeof obj.enabled === "boolean" ? obj.enabled : true,
    templateId: cleanString(obj.templateId, 60, def.templateId),
    layoutStyle,
    brand,
    colors,
    semanticOverrides,
    typography,
    components,
    sections,
    seasons,
    content: {
      galleryItems,
      testimonials,
      location,
      socialLinks,
    },
    timezone: cleanString(
      obj.timezone,
      60,
      fallbackSettings?.studio_timezone || def.timezone
    ),
  };
}

/**
 * Resolves the active Modular Theme Studio config for rendering:
 * - If DB has an explicit `theme_studio_config` object: respect its `enabled` flag.
 * - If DB has `null` AND we are in `dev` (`dev-main`), default to Natural Spa preview
 *   so the user can test Option 2 right away and revert with 1 click (`enabled: false`).
 * - In Production (`!isDevEnvironment`), `null` stays classic (`null`).
 */
export function resolveActiveThemeStudioConfig(
  settings: Partial<SiteSettings> | null | undefined,
  isDevEnvironment: boolean
): ThemeStudioConfig | null {
  if (settings?.theme_studio_config && typeof settings.theme_studio_config === "object") {
    const sanitized = sanitizeThemeStudioConfig(settings.theme_studio_config, settings);
    return sanitized.enabled ? sanitized : null;
  }
  if (isDevEnvironment) {
    return sanitizeThemeStudioConfig(
      {
        ...DEFAULT_NATURAL_SPA_CONFIG,
        brand: {
          ...DEFAULT_NATURAL_SPA_CONFIG.brand,
          name: settings?.brand_name || DEFAULT_NATURAL_SPA_CONFIG.brand.name,
          tagline:
            settings?.brand_tagline || DEFAULT_NATURAL_SPA_CONFIG.brand.tagline,
          logoUrl:
            settings?.logo_url && isSafeLogoUrl(settings.logo_url)
              ? settings.logo_url
              : DEFAULT_NATURAL_SPA_CONFIG.brand.logoUrl,
        },
        timezone: settings?.studio_timezone || DEFAULT_NATURAL_SPA_CONFIG.timezone,
      },
      settings
    );
  }
  return null;
}

/**
 * Returns the initial draft for the Admin Modular Theme Studio editor
 * (even when currently disabled, so the admin can tweak & re-enable with 1 click).
 */
export function resolveEditableThemeStudioConfig(
  settings: Partial<SiteSettings> | null | undefined,
  isDevEnvironment: boolean
): ThemeStudioConfig {
  if (settings?.theme_studio_config && typeof settings.theme_studio_config === "object") {
    return sanitizeThemeStudioConfig(settings.theme_studio_config, settings);
  }
  return sanitizeThemeStudioConfig(
    {
      ...DEFAULT_NATURAL_SPA_CONFIG,
      enabled: isDevEnvironment,
      brand: {
        ...DEFAULT_NATURAL_SPA_CONFIG.brand,
        name: settings?.brand_name || DEFAULT_NATURAL_SPA_CONFIG.brand.name,
        tagline:
          settings?.brand_tagline || DEFAULT_NATURAL_SPA_CONFIG.brand.tagline,
        logoUrl:
          settings?.logo_url && isSafeLogoUrl(settings.logo_url)
            ? settings.logo_url
            : DEFAULT_NATURAL_SPA_CONFIG.brand.logoUrl,
      },
      timezone: settings?.studio_timezone || DEFAULT_NATURAL_SPA_CONFIG.timezone,
    },
    settings
  );
}

// ============================================================================
// Recurring Seasonal Rule Evaluator (handles Dec 1 -> Jan 8 wraparound!)
// ============================================================================

export function isSeasonRuleActiveOnDate(
  rule: ThemeSeasonRule,
  todayISO: string
): boolean {
  if (!rule.enabled) return false;
  if (!rule.startDate || !rule.endDate) return true;

  if (!rule.repeatAnnually) {
    return todayISO >= rule.startDate && todayISO <= rule.endDate;
  }

  const todayMD = todayISO.slice(5, 10); // MM-DD
  const startMD = rule.startDate.slice(5, 10);
  const endMD = rule.endDate.slice(5, 10);

  if (startMD <= endMD) {
    return todayMD >= startMD && todayMD <= endMD;
  }
  // Wraps across year boundary (e.g., 12-01 to 01-08)
  return todayMD >= startMD || todayMD <= endMD;
}

export function resolveActiveSeasonRule(
  config: ThemeStudioConfig,
  timezoneOverride?: string
): ThemeSeasonRule | null {
  const tz = timezoneOverride || config.timezone || "America/Bogota";
  const todayISO = getNowInTimezone(tz).isoDate;

  const active = config.seasons
    .filter((rule) => isSeasonRuleActiveOnDate(rule, todayISO))
    .sort((a, b) => (b.priority || 0) - (a.priority || 0));

  return active[0] ?? null;
}

// ============================================================================
// CSS Variables Generator for Modular Theme Studio
// ============================================================================

export function resolveThemeStudioVariables(
  config: ThemeStudioConfig,
  activeSeason: ThemeSeasonRule | null
): Record<string, string> {
  const applySeasonPalette = Boolean(activeSeason && !activeSeason.keepBasePalette);
  const ov = config.semanticOverrides;

  const baseBg = applySeasonPalette
    ? activeSeason!.palette.background
    : config.colors.background;
  const basePrimary = applySeasonPalette
    ? activeSeason!.palette.primary
    : config.colors.primary;
  const baseAccent = applySeasonPalette
    ? activeSeason!.palette.accent
    : config.colors.accent;

  const bg = ov.background || baseBg;
  const surface = ov.surface || config.colors.surface;
  const fg = ov.textPrimary || config.colors.text;
  const primary = ov.primaryButtonBg || basePrimary;
  const primaryFg = ov.primaryButtonText || pickReadableTextColor(primary);
  const accent = baseAccent;
  const accentFg = pickReadableTextColor(accent);

  const surfaceMuted = ov.surfaceMuted || mixHex(bg, fg, 0.07);
  const mutedFg = ov.textSecondary || mixHex(fg, bg, 0.36);
  const border = ov.border || mixHex(bg, fg, 0.15);

  const headerBg = ov.headerBg || bg;
  const headerText = ov.headerText || fg;
  const footerBg = ov.footerBg || primary;
  const footerText = ov.footerText || pickReadableTextColor(footerBg);
  const inputBg = ov.inputBg || surface;
  const inputBorder = ov.inputBorder || border;
  const focusRing = ov.focusRing || accent;

  const displayStack = resolveFontStack(config.typography.headingFont, "serif");
  const sansStack = resolveFontStack(config.typography.bodyFont, "sans");

  const letterSpacingVal =
    config.typography.letterSpacing === "tight"
      ? "-0.015em"
      : config.typography.letterSpacing === "wide"
      ? "0.03em"
      : "0em";

  const lineHeightVal =
    config.typography.lineHeight === "compact"
      ? "1.4"
      : config.typography.lineHeight === "relaxed"
      ? "1.65"
      : "1.52";

  const shadowVal =
    config.components.shadowDepth === "none"
      ? "none"
      : config.components.shadowDepth === "elevated"
      ? "0 14px 34px -12px rgba(29, 40, 33, 0.14)"
      : "0 6px 20px -10px rgba(29, 40, 33, 0.09)";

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
    "--header-bg": headerBg,
    "--header-text": headerText,
    "--footer-bg": footerBg,
    "--footer-text": footerText,
    "--input-bg": inputBg,
    "--input-border": inputBorder,
    "--focus-ring": focusRing,
    "--font-display-active": displayStack,
    "--font-sans-active": sansStack,
    "--ui-base-size": `${config.typography.baseSizePx}px`,
    "--ui-heading-weight": String(config.typography.headingWeight),
    "--ui-body-weight": String(config.typography.bodyWeight),
    "--ui-letter-spacing": letterSpacingVal,
    "--ui-line-height": lineHeightVal,
    "--ui-card-radius": `${config.components.cardRadiusPx}px`,
    "--ui-btn-radius": `${config.components.buttonRadiusPx}px`,
    "--ui-input-radius": `${config.components.inputRadiusPx}px`,
    "--ui-border-width": `${config.components.borderWidthPx}px`,
    "--ui-card-shadow": shadowVal,
  };
}
