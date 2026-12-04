"use client";

import { useMemo, useState, type CSSProperties } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  Maximize2,
  Monitor,
  Palette,
  Plus,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import {
  BORDER_RADIUS_STYLES,
  CURRENCY_OPTIONS,
  FONT_PAIRINGS,
  SEASONAL_INTENSITIES,
  SEASONAL_THEMES,
  THEME_PRESETS,
  formatCurrency,
  resolveThemeVariables,
} from "@/lib/themes";
import {
  extractPaletteFromImageUrl,
  getContrastGrade,
  getContrastRatio,
  pickReadableTextColor,
} from "@/lib/color-utils";
import { isSeasonalScheduleActive } from "@/components/SeasonalOverlay";
import type {
  BorderRadiusStyle,
  CustomThemePreset,
  FontPairingId,
  SeasonalIntensity,
  SeasonalThemeId,
  Service,
  SiteSettings,
  ThemePresetId,
} from "@/lib/types";

export interface BrandingDraft {
  brandName: string;
  brandTagline: string;
  logoUrl: string;
  themePreset: ThemePresetId;
  customBg: string;
  customSurface: string;
  customPrimary: string;
  customAccent: string;
  customForeground: string;
  fontPairing: FontPairingId;
  borderRadius: BorderRadiusStyle;
  savedCustomThemes: CustomThemePreset[];
  seasonalTheme: SeasonalThemeId;
  seasonalBannerText: string;
  seasonalIntensity: SeasonalIntensity;
  seasonalStartDate: string;
  seasonalEndDate: string;
  seasonalBannerEnabled: boolean;
  seasonalBannerBg: string;
  seasonalBannerTextColor: string;
  currencyCode: string;
  currencyLocale: string;
  notificationEmail: string;
}

interface AdminBrandingStudioProps {
  draft: BrandingDraft;
  onChange: (patch: Partial<BrandingDraft>) => void;
  onPreviewLive: (nextDraft: BrandingDraft) => void;
  onLogoUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  uploadingLogo: boolean;
  isDirty: boolean;
  isPending: boolean;
  onSubmit: (e: React.FormEvent) => void;
  onNotify: (type: "success" | "error", message: string) => void;
  sampleServices: Service[];
  settings: SiteSettings;
}

const PREVIEW_PARTICLES = [
  { left: "6%", delay: "0s", duration: "11s" },
  { left: "16%", delay: "2.4s", duration: "13s" },
  { left: "26%", delay: "1.1s", duration: "12s" },
  { left: "37%", delay: "3.2s", duration: "14s" },
  { left: "48%", delay: "1.8s", duration: "12.5s" },
  { left: "58%", delay: "4s", duration: "11.8s" },
  { left: "68%", delay: "0.7s", duration: "13.5s" },
  { left: "78%", delay: "2.2s", duration: "11.2s" },
  { left: "86%", delay: "3.7s", duration: "12.8s" },
  { left: "93%", delay: "1.4s", duration: "13.2s" },
  { left: "12%", delay: "5.2s", duration: "11.5s" },
  { left: "31%", delay: "4.6s", duration: "12.2s" },
  { left: "62%", delay: "5.8s", duration: "11.6s" },
  { left: "82%", delay: "4.9s", duration: "12.4s" },
];

export function AdminBrandingStudio({
  draft,
  onChange,
  onPreviewLive,
  onLogoUpload,
  uploadingLogo,
  isDirty,
  isPending,
  onSubmit,
  onNotify,
  sampleServices,
  settings,
}: AdminBrandingStudioProps) {
  const [themeNameInput, setThemeNameInput] = useState("");
  const [editingThemeId, setEditingThemeId] = useState<string | null>(null);
  const [extractingLogo, setExtractingLogo] = useState(false);

  // Interactive Live Preview controls
  const [previewViewport, setPreviewViewport] = useState<"mobile" | "desktop">(
    "mobile"
  );
  const [previewScreen, setPreviewScreen] = useState<"home" | "booking">(
    "home"
  );
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

  function updateDraft(patch: Partial<BrandingDraft>, syncLiveTheme = false) {
    const merged: BrandingDraft = { ...draft, ...patch };
    onChange(patch);
    if (syncLiveTheme) {
      onPreviewLive(merged);
    }
  }

  const basePreset = THEME_PRESETS[draft.themePreset] ?? THEME_PRESETS.champagne;

  const effectiveColors = useMemo(
    () => ({
      bg: draft.customBg || basePreset.bg,
      surface: draft.customSurface || basePreset.surface,
      primary: draft.customPrimary || basePreset.primary,
      accent: draft.customAccent || basePreset.accent,
      fg: draft.customForeground || basePreset.fg,
    }),
    [
      draft.customBg,
      draft.customSurface,
      draft.customPrimary,
      draft.customAccent,
      draft.customForeground,
      basePreset,
    ]
  );

  const previewVars = useMemo(
    () =>
      resolveThemeVariables({
        theme_preset: draft.themePreset,
        custom_background: draft.customBg || null,
        custom_surface: draft.customSurface || null,
        custom_primary: draft.customPrimary || null,
        custom_accent: draft.customAccent || null,
        custom_foreground: draft.customForeground || null,
        font_pairing: draft.fontPairing,
        border_radius: draft.borderRadius,
      }),
    [draft]
  );

  // WCAG Accessibility Contrast Checks
  const contrastBg = useMemo(() => {
    const ratio = getContrastRatio(effectiveColors.fg, effectiveColors.bg);
    return { ratio, ...getContrastGrade(ratio) };
  }, [effectiveColors.fg, effectiveColors.bg]);

  const contrastSurface = useMemo(() => {
    const ratio = getContrastRatio(effectiveColors.fg, effectiveColors.surface);
    return { ratio, ...getContrastGrade(ratio) };
  }, [effectiveColors.fg, effectiveColors.surface]);

  const effectiveBannerBg =
    draft.seasonalBannerBg || previewVars["--primary"] || effectiveColors.primary;
  const effectiveBannerText =
    draft.seasonalBannerTextColor ||
    previewVars["--primary-fg"] ||
    pickReadableTextColor(effectiveBannerBg);

  const contrastBanner = useMemo(() => {
    const ratio = getContrastRatio(effectiveBannerText, effectiveBannerBg);
    return { ratio, ...getContrastGrade(ratio) };
  }, [effectiveBannerText, effectiveBannerBg]);

  const hasContrastIssue = !contrastBg.ok || !contrastSurface.ok;

  const hasAnyCustomColor = Boolean(
    draft.customBg ||
      draft.customSurface ||
      draft.customPrimary ||
      draft.customAccent ||
      draft.customForeground
  );

  function handleFixContrastAuto() {
    const bestOnBg = pickReadableTextColor(effectiveColors.bg);
    const ratioOnSurface = getContrastRatio(bestOnBg, effectiveColors.surface);
    const patch: Partial<BrandingDraft> = {
      customForeground: bestOnBg,
    };
    if (ratioOnSurface < 4.5) {
      patch.customSurface =
        bestOnBg === "#1B1410" ? "#FFFDFB" : "#1E1A18";
    }
    updateDraft(patch, true);
    onNotify("success", "Contraste ajustado automáticamente a nivel WCAG AA/AAA.");
  }

  async function handleExtractFromLogo() {
    setExtractingLogo(true);
    try {
      const palette = await extractPaletteFromImageUrl(
        draft.logoUrl || "/amelia-logo.jpg"
      );
      updateDraft(
        {
          customBg: palette.background,
          customSurface: palette.surface,
          customPrimary: palette.primary,
          customAccent: palette.accent,
          customForeground: palette.foreground,
        },
        true
      );
      onNotify(
        "success",
        "¡Paleta de 5 colores generada automáticamente desde tu logo!"
      );
    } catch (err) {
      onNotify(
        "error",
        err instanceof Error
          ? err.message
          : "No se pudo extraer la paleta del logo."
      );
    } finally {
      setExtractingLogo(false);
    }
  }

  function handleSaveOrUpdateCustomTheme() {
    const cleanName =
      themeNameInput.trim() ||
      `Mi tema ${draft.savedCustomThemes.length + 1}`;

    if (editingThemeId) {
      const updated = draft.savedCustomThemes.map((t) =>
        t.id === editingThemeId
          ? {
              ...t,
              name: cleanName,
              background: effectiveColors.bg,
              surface: effectiveColors.surface,
              primary: effectiveColors.primary,
              accent: effectiveColors.accent,
              foreground: effectiveColors.fg,
              font_pairing: draft.fontPairing,
              border_radius: draft.borderRadius,
            }
          : t
      );
      updateDraft({ savedCustomThemes: updated });
      setEditingThemeId(null);
      setThemeNameInput("");
      onNotify(
        "success",
        `Tema "${cleanName}" actualizado. Confirma en "Guardar y publicar marca y tema" para almacenarlo.`
      );
      return;
    }

    const nextPreset: CustomThemePreset = {
      id: `custom-${Date.now()}`,
      name: cleanName,
      background: effectiveColors.bg,
      surface: effectiveColors.surface,
      primary: effectiveColors.primary,
      accent: effectiveColors.accent,
      foreground: effectiveColors.fg,
      font_pairing: draft.fontPairing,
      border_radius: draft.borderRadius,
    };

    updateDraft({
      savedCustomThemes: [...draft.savedCustomThemes, nextPreset],
    });
    setThemeNameInput("");
    onNotify(
      "success",
      `Tema "${cleanName}" agregado a tus temas guardados. Confirma al final para guardarlo.`
    );
  }

  function handleApplySavedTheme(saved: CustomThemePreset) {
    updateDraft(
      {
        customBg: saved.background,
        customSurface: saved.surface || "",
        customPrimary: saved.primary,
        customAccent: saved.accent,
        customForeground: saved.foreground || "",
        fontPairing: saved.font_pairing ?? draft.fontPairing,
        borderRadius: saved.border_radius ?? draft.borderRadius,
      },
      true
    );
  }

  function handleStartEditSavedTheme(saved: CustomThemePreset) {
    setEditingThemeId(saved.id);
    setThemeNameInput(saved.name);
    handleApplySavedTheme(saved);
  }

  function handleDeleteSavedTheme(presetId: string) {
    if (editingThemeId === presetId) {
      setEditingThemeId(null);
      setThemeNameInput("");
    }
    updateDraft({
      savedCustomThemes: draft.savedCustomThemes.filter(
        (t) => t.id !== presetId
      ),
    });
  }

  const seasonMeta = SEASONAL_THEMES[draft.seasonalTheme] ?? SEASONAL_THEMES.none;
  const seasonScheduledNow = isSeasonalScheduleActive(
    draft.seasonalStartDate || null,
    draft.seasonalEndDate || null,
    settings.studio_timezone || "America/Bogota"
  );
  const seasonScheduleLabel = (() => {
    if (draft.seasonalTheme === "none") return null;
    if (!draft.seasonalStartDate && !draft.seasonalEndDate) {
      return "Siempre activo mientras esté seleccionado";
    }
    if (seasonScheduledNow) {
      return "Activo hoy según las fechas programadas";
    }
    if (draft.seasonalStartDate) {
      return `Programado · inicia el ${draft.seasonalStartDate}`;
    }
    return `Finalizado el ${draft.seasonalEndDate}`;
  })();

  const previewServices = useMemo(() => {
    const activeMain = sampleServices
      .filter((s) => s.category === "main" && s.is_active)
      .slice(0, 3);
    if (activeMain.length > 0) return activeMain;
    return [
      {
        id: "demo-1",
        name: "Acrílico o Polygel Esculpido",
        description: "Extensión personalizada de larga duración.",
        category: "main" as const,
        duration_minutes: 120,
        price: 120000,
        allow_quantity: false,
        is_active: true,
        sort_order: 1,
        created_at: "",
        updated_at: "",
      },
      {
        id: "demo-2",
        name: "Manicura Semipermanente",
        description: "Limpieza profunda y esmaltado de brillo espejo.",
        category: "main" as const,
        duration_minutes: 60,
        price: 55000,
        allow_quantity: false,
        is_active: true,
        sort_order: 2,
        created_at: "",
        updated_at: "",
      },
    ];
  }, [sampleServices]);

  function renderLivePreviewCanvas(inModal = false) {
    const isMobileFrame = previewViewport === "mobile";
    const radiusStyle = BORDER_RADIUS_STYLES[draft.borderRadius];
    const particleCount =
      draft.seasonalTheme !== "none"
        ? SEASONAL_INTENSITIES[draft.seasonalIntensity].count
        : 0;
    const displayRibbon =
      draft.seasonalBannerText.trim() || seasonMeta.defaultBanner;

    return (
      <div className="space-y-3">
        {/* Preview Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-border bg-bg/60 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setPreviewScreen("home")}
              className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                previewScreen === "home"
                  ? "bg-primary text-primary-fg"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              Inicio
            </button>
            <button
              type="button"
              onClick={() => setPreviewScreen("booking")}
              className={`rounded-lg px-2.5 py-1 font-semibold transition cursor-pointer ${
                previewScreen === "booking"
                  ? "bg-primary text-primary-fg"
                  : "text-muted-fg hover:text-fg"
              }`}
            >
              Reservas
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-xl border border-border bg-bg/60 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setPreviewViewport("mobile")}
                title="Vista móvil"
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium transition cursor-pointer ${
                  isMobileFrame
                    ? "bg-accent text-accent-fg"
                    : "text-muted-fg hover:text-fg"
                }`}
              >
                <Smartphone className="h-3 w-3" />
                Móvil
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport("desktop")}
                title="Vista escritorio"
                className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-medium transition cursor-pointer ${
                  !isMobileFrame
                    ? "bg-accent text-accent-fg"
                    : "text-muted-fg hover:text-fg"
                }`}
              >
                <Monitor className="h-3 w-3" />
                Escritorio
              </button>
            </div>

            {!inModal && (
              <button
                type="button"
                onClick={() => setPreviewModalOpen(true)}
                title="Ampliar vista previa"
                className="rounded-xl border border-border bg-bg/60 p-1.5 text-muted-fg hover:border-accent/50 hover:text-accent cursor-pointer"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Device Frame */}
        <div className="flex justify-center rounded-2xl border border-border/80 bg-surface-muted/45 p-3 sm:p-4 overflow-hidden">
          <div
            data-ui-radius={draft.borderRadius}
            style={{
              ...(previewVars as CSSProperties),
              backgroundColor: previewVars["--bg"],
              color: previewVars["--fg"],
              fontFamily: previewVars["--font-sans-active"],
            }}
            className={`relative overflow-hidden border shadow-xl transition-all duration-300 ${
              isMobileFrame
                ? "w-full max-w-[330px] rounded-[28px] border-black/20"
                : "w-full rounded-2xl border-black/15"
            }`}
          >
            {/* Device Top Chrome */}
            <div
              style={{
                backgroundColor: previewVars["--surface"],
                borderColor: previewVars["--border"],
              }}
              className="flex items-center justify-between border-b px-3.5 py-1.5 text-[10px] opacity-80"
            >
              {isMobileFrame ? (
                <>
                  <span className="font-semibold">9:41</span>
                  <span className="h-1.5 w-12 rounded-full bg-current opacity-20" />
                  <span>5G · 100%</span>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-400" />
                    <span className="h-2 w-2 rounded-full bg-amber-400" />
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  </div>
                  <span className="truncate opacity-75">
                    amelia-studio-nine.vercel.app
                    {previewScreen === "booking" ? "/reservar" : ""}
                  </span>
                  <span className="w-8" />
                </>
              )}
            </div>

            {/* Live Seasonal Particles inside Preview */}
            {draft.seasonalTheme !== "none" && particleCount > 0 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none"
              >
                {PREVIEW_PARTICLES.slice(0, particleCount).map((p, idx) => (
                  <span
                    key={idx}
                    style={{
                      left: p.left,
                      animationDelay: p.delay,
                      animationDuration: p.duration,
                      color: previewVars["--accent"],
                    }}
                    className={`seasonal-particle absolute -top-4 text-xs ${
                      draft.seasonalIntensity === "festive"
                        ? "opacity-55"
                        : "opacity-35"
                    }`}
                  >
                    {seasonMeta.symbols[idx % seasonMeta.symbols.length]}
                  </span>
                ))}
              </div>
            )}

            {/* Seasonal Ribbon inside Preview */}
            {draft.seasonalTheme !== "none" &&
              draft.seasonalBannerEnabled &&
              displayRibbon && (
                <div
                  style={{
                    backgroundColor: effectiveBannerBg,
                    color: effectiveBannerText,
                  }}
                  className="relative z-20 px-3 py-1.5 text-center text-[10px] font-medium"
                >
                  <span className="mr-1">{seasonMeta.symbols[0]}</span>
                  {displayRibbon}
                  <span className="ml-1">{seasonMeta.symbols[1]}</span>
                </div>
              )}

            {/* Mini Navbar */}
            <div
              style={{
                borderColor: previewVars["--border"],
                backgroundColor: previewVars["--bg"],
              }}
              className="relative z-20 flex items-center justify-between border-b px-3.5 py-2.5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <div
                  style={{
                    borderColor: previewVars["--border"],
                    borderRadius: radiusStyle.buttonRadius,
                  }}
                  className="h-7 w-7 shrink-0 overflow-hidden border"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={draft.logoUrl || "/amelia-logo.jpg"}
                    alt="Logo"
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <p
                    style={{ fontFamily: previewVars["--font-display-active"] }}
                    className="truncate text-sm font-bold leading-none"
                  >
                    {draft.brandName || "AMELIA"}
                  </p>
                  <p
                    style={{ color: previewVars["--muted-fg"] }}
                    className="truncate text-[9px]"
                  >
                    {draft.brandTagline || "Nail Studio"}
                  </p>
                </div>
              </div>
              <span
                style={{
                  backgroundColor: previewVars["--primary"],
                  color: previewVars["--primary-fg"],
                  borderRadius: radiusStyle.buttonRadius,
                }}
                className="px-2.5 py-1 text-[10px] font-semibold shrink-0"
              >
                {previewScreen === "home" ? "Reservar" : "Mis citas"}
              </span>
            </div>

            {/* Screen Content */}
            {previewScreen === "home" ? (
              <div className="relative z-20 space-y-3.5 p-4">
                <div className="space-y-2 text-center py-2">
                  <span
                    style={{
                      color: previewVars["--accent"],
                      borderColor: previewVars["--border"],
                      backgroundColor: previewVars["--surface"],
                      borderRadius: radiusStyle.buttonRadius,
                    }}
                    className="inline-block border px-2.5 py-0.5 text-[9px] font-semibold uppercase tracking-widest"
                  >
                    {draft.seasonalTheme !== "none"
                      ? `${seasonMeta.emoji} ${seasonMeta.name}`
                      : "Estudio Boutique"}
                  </span>
                  <h4
                    style={{ fontFamily: previewVars["--font-display-active"] }}
                    className={`${
                      isMobileFrame ? "text-2xl" : "text-3xl"
                    } font-semibold leading-tight`}
                  >
                    {draft.brandName || "AMELIA"}
                  </h4>
                  <p
                    style={{ color: previewVars["--muted-fg"] }}
                    className="mx-auto max-w-xs text-[11px] leading-relaxed"
                  >
                    {draft.brandTagline ||
                      "Manicuría de autor, atención personalizada y agenda en línea."}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                    <span
                      style={{
                        backgroundColor: previewVars["--primary"],
                        color: previewVars["--primary-fg"],
                        borderRadius: radiusStyle.buttonRadius,
                      }}
                      className="px-3.5 py-1.5 text-[11px] font-semibold shadow-xs"
                    >
                      Agendar mi cita
                    </span>
                    <span
                      style={{
                        backgroundColor: previewVars["--accent"],
                        color: previewVars["--accent-fg"],
                        borderRadius: radiusStyle.buttonRadius,
                      }}
                      className="px-3 py-1.5 text-[11px] font-semibold"
                    >
                      Ver servicios
                    </span>
                  </div>
                </div>

                {/* Featured Services Cards */}
                <div
                  className={`grid gap-2 ${
                    isMobileFrame ? "grid-cols-1" : "grid-cols-2"
                  }`}
                >
                  {previewServices.slice(0, 2).map((svc) => (
                    <div
                      key={svc.id}
                      style={{
                        backgroundColor: previewVars["--surface"],
                        borderColor: previewVars["--border"],
                        borderRadius: radiusStyle.cardRadius,
                      }}
                      className="border p-3 space-y-1 shadow-2xs"
                    >
                      <p className="text-xs font-semibold leading-snug">
                        {svc.name}
                      </p>
                      <p
                        style={{ color: previewVars["--muted-fg"] }}
                        className="text-[10px] line-clamp-1"
                      >
                        {svc.description || "Servicio profesional boutique"}
                      </p>
                      <div className="flex items-center justify-between pt-1 text-[11px]">
                        <span
                          style={{ color: previewVars["--accent"] }}
                          className="font-bold"
                        >
                          {formatCurrency(
                            Number(svc.price),
                            draft.currencyCode,
                            draft.currencyLocale
                          )}
                        </span>
                        <span
                          style={{ color: previewVars["--muted-fg"] }}
                          className="inline-flex items-center gap-0.5 text-[10px]"
                        >
                          <Clock className="h-2.5 w-2.5" />
                          {svc.duration_minutes}m
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="relative z-20 space-y-3 p-4">
                <div>
                  <p
                    style={{ color: previewVars["--accent"] }}
                    className="text-[9px] font-semibold uppercase tracking-widest"
                  >
                    Panel de Reservas
                  </p>
                  <h4
                    style={{ fontFamily: previewVars["--font-display-active"] }}
                    className="text-xl font-semibold"
                  >
                    Hola, Camila ✨
                  </h4>
                </div>

                <div
                  className={`grid gap-2.5 ${
                    isMobileFrame ? "grid-cols-1" : "grid-cols-12"
                  }`}
                >
                  <div
                    className={`space-y-2 ${
                      isMobileFrame ? "" : "col-span-7"
                    }`}
                  >
                    {previewServices.slice(0, 2).map((svc, idx) => (
                      <div
                        key={svc.id}
                        style={{
                          backgroundColor: previewVars["--surface"],
                          borderColor:
                            idx === 0
                              ? previewVars["--accent"]
                              : previewVars["--border"],
                          borderRadius: radiusStyle.cardRadius,
                        }}
                        className="flex items-center justify-between gap-2 border p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[11px] font-semibold">
                            {svc.name}
                          </p>
                          <p
                            style={{ color: previewVars["--muted-fg"] }}
                            className="text-[10px]"
                          >
                            {svc.duration_minutes} min ·{" "}
                            {formatCurrency(
                              Number(svc.price),
                              draft.currencyCode,
                              draft.currencyLocale
                            )}
                          </p>
                        </div>
                        <span
                          style={{
                            backgroundColor:
                              idx === 0
                                ? previewVars["--accent"]
                                : previewVars["--surface-muted"],
                            color:
                              idx === 0
                                ? previewVars["--accent-fg"]
                                : previewVars["--fg"],
                            borderRadius: radiusStyle.buttonRadius,
                          }}
                          className="px-2 py-0.5 text-[10px] font-bold shrink-0"
                        >
                          {idx === 0 ? "1" : "+"}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Summary Card */}
                  <div
                    style={{
                      backgroundColor: previewVars["--surface"],
                      borderColor: previewVars["--border"],
                      borderRadius: radiusStyle.cardRadius,
                    }}
                    className={`border p-3 space-y-2 ${
                      isMobileFrame ? "" : "col-span-5"
                    }`}
                  >
                    <p className="text-[10px] font-semibold uppercase tracking-wider opacity-70">
                      Resumen
                    </p>
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span>Total</span>
                      <span style={{ color: previewVars["--accent"] }}>
                        {formatCurrency(
                          Number(previewServices[0]?.price ?? 80000),
                          draft.currencyCode,
                          draft.currencyLocale
                        )}
                      </span>
                    </div>
                    <div
                      style={{
                        backgroundColor: previewVars["--primary"],
                        color: previewVars["--primary-fg"],
                        borderRadius: radiusStyle.buttonRadius,
                      }}
                      className="w-full py-1.5 text-center text-[10px] font-semibold"
                    >
                      Confirmar reserva
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-6 sm:mt-8">
      <div className="grid gap-6 xl:grid-cols-12 items-start">
        {/* ==================== LEFT COLUMN: ALL STUDIO CONTROLS ==================== */}
        <div className="space-y-6 xl:col-span-7 min-w-0">
          {/* 1. Identity & Logo */}
          <div className="rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-fg">
                Identidad y Logo
              </h2>
              <p className="mt-1 text-xs text-muted-fg">
                Personaliza el nombre, subtítulo, moneda y logo oficial de tu
                estudio.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <div className="h-20 w-20 overflow-hidden rounded-2xl border border-border bg-surface-muted shadow-xs shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={draft.logoUrl || "/amelia-logo.jpg"}
                  alt="Vista previa del logo"
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="space-y-2 flex-1 min-w-[200px]">
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-medium text-primary-fg hover:opacity-90 cursor-pointer">
                    {uploadingLogo ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    Subir logo
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      onChange={onLogoUpload}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={extractingLogo}
                    onClick={handleExtractFromLogo}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-accent/45 bg-accent/10 px-3 py-2 text-xs font-semibold text-accent hover:bg-accent hover:text-accent-fg transition disabled:opacity-50 cursor-pointer"
                  >
                    {extractingLogo ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="h-3.5 w-3.5" />
                    )}
                    Extraer paleta del logo
                  </button>
                  <button
                    type="button"
                    onClick={() => updateDraft({ logoUrl: "/amelia-logo.jpg" })}
                    className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Original
                  </button>
                </div>
                <p className="text-[11px] text-muted-fg">
                  PNG, JPG, WebP o SVG · Máx. 5 MB · Extrae automáticamente una
                  paleta boutique desde tu logo.
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-fg">
                  Nombre de la marca
                </label>
                <input
                  type="text"
                  required
                  value={draft.brandName}
                  onChange={(e) => updateDraft({ brandName: e.target.value })}
                  className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted-fg">
                  Slogan / Subtítulo
                </label>
                <input
                  type="text"
                  value={draft.brandTagline}
                  onChange={(e) =>
                    updateDraft({ brandTagline: e.target.value })
                  }
                  className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted-fg">
                  Moneda de precios
                </label>
                <select
                  value={draft.currencyCode}
                  onChange={(e) => {
                    const chosen = CURRENCY_OPTIONS.find(
                      (c) => c.code === e.target.value
                    );
                    updateDraft({
                      currencyCode: e.target.value,
                      currencyLocale: chosen?.locale ?? draft.currencyLocale,
                    });
                  }}
                  className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-muted-fg">
                  Correo de alertas
                </label>
                <input
                  type="email"
                  required
                  value={draft.notificationEmail}
                  onChange={(e) =>
                    updateDraft({ notificationEmail: e.target.value })
                  }
                  className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* 2. Advanced 5-Color System + Saved Custom Themes */}
          <div className="rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-accent">
                  <Palette className="h-3.5 w-3.5" />
                  Sistema de Color Avanzado
                </div>
                <h2 className="mt-1 font-display text-2xl font-semibold text-fg">
                  Paletas y Colores Personalizados
                </h2>
                <p className="mt-1 text-xs text-muted-fg">
                  Elige una paleta base o ajusta los 5 colores de tu interfaz
                  con verificación de contraste WCAG en vivo.
                </p>
              </div>
            </div>

            {/* Base Theme Presets */}
            <div className="grid gap-2 sm:grid-cols-2">
              {Object.values(THEME_PRESETS).map((preset) => {
                const selected = draft.themePreset === preset.id && !hasAnyCustomColor;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      updateDraft(
                        {
                          themePreset: preset.id,
                          customBg: "",
                          customSurface: "",
                          customPrimary: "",
                          customAccent: "",
                          customForeground: "",
                        },
                        true
                      )
                    }
                    className={`flex items-center justify-between gap-2.5 rounded-2xl border p-3 text-left transition cursor-pointer ${
                      selected
                        ? "border-accent bg-accent/10 ring-2 ring-accent/20"
                        : "border-border bg-bg/30 hover:bg-surface-muted/40"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-fg">
                        {preset.name}
                      </p>
                      <p className="line-clamp-1 text-[11px] text-muted-fg">
                        {preset.description}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {preset.swatches.map((hex) => (
                        <span
                          key={hex}
                          data-keep-round="true"
                          className="h-5 w-5 rounded-full border border-black/15 shadow-2xs"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 5-Color Custom Controls */}
            <div className="rounded-2xl border border-border bg-bg/40 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-fg">
                  Colores personalizados (5 variables)
                </p>
                {hasAnyCustomColor && (
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft(
                        {
                          customBg: "",
                          customSurface: "",
                          customPrimary: "",
                          customAccent: "",
                          customForeground: "",
                        },
                        true
                      )
                    }
                    className="text-xs underline text-muted-fg hover:text-fg cursor-pointer"
                  >
                    Restablecer colores
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  {
                    label: "Fondo principal",
                    value: effectiveColors.bg,
                    onPick: (v: string) => updateDraft({ customBg: v }, true),
                  },
                  {
                    label: "Tarjetas",
                    value: effectiveColors.surface,
                    onPick: (v: string) =>
                      updateDraft({ customSurface: v }, true),
                  },
                  {
                    label: "Principal",
                    value: effectiveColors.primary,
                    onPick: (v: string) =>
                      updateDraft({ customPrimary: v }, true),
                  },
                  {
                    label: "Acento",
                    value: effectiveColors.accent,
                    onPick: (v: string) =>
                      updateDraft({ customAccent: v }, true),
                  },
                  {
                    label: "Texto",
                    value: effectiveColors.fg,
                    onPick: (v: string) =>
                      updateDraft({ customForeground: v }, true),
                  },
                ].map((c) => (
                  <label
                    key={c.label}
                    className="space-y-1 text-[11px] font-medium text-muted-fg"
                  >
                    <span className="block truncate">{c.label}</span>
                    <input
                      type="color"
                      value={c.value}
                      onChange={(e) => c.onPick(e.target.value)}
                      className="h-9 w-full cursor-pointer rounded-lg border border-border bg-surface p-1"
                    />
                    <span className="block font-mono text-[10px] uppercase opacity-80">
                      {c.value}
                    </span>
                  </label>
                ))}
              </div>

              {/* WCAG Contrast Accessibility Indicator */}
              {hasContrastIssue ? (
                <div className="flex flex-col gap-2.5 rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <div>
                      <p className="font-semibold">
                        Alerta de contraste (accesibilidad)
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed">
                        Texto sobre fondo:{" "}
                        <strong>{contrastBg.ratio.toFixed(1)}:1</strong> · Texto
                        sobre tarjetas:{" "}
                        <strong>{contrastSurface.ratio.toFixed(1)}:1</strong>{" "}
                        (recomendado mínimo 4.5:1 para lectura cómoda).
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleFixContrastAuto}
                    className="shrink-0 rounded-xl bg-amber-800 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-900 cursor-pointer"
                  >
                    Corregir contraste
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-600/10 px-3 py-2 text-[11px] text-emerald-900">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                    Contraste accesible ({contrastBg.level})
                  </span>
                  <span>
                    Fondo {contrastBg.ratio.toFixed(1)}:1 · Tarjetas{" "}
                    {contrastSurface.ratio.toFixed(1)}:1
                  </span>
                </div>
              )}

              {/* Save / Edit Custom Theme Bar */}
              <div className="space-y-2 border-t border-border/60 pt-3">
                {editingThemeId && (
                  <div className="flex items-center justify-between rounded-xl bg-accent/10 px-3 py-1.5 text-[11px] font-medium text-accent">
                    <span>
                      Editando tema guardado:{" "}
                      <strong>{themeNameInput || "Sin nombre"}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingThemeId(null);
                        setThemeNameInput("");
                      }}
                      className="underline hover:opacity-80 cursor-pointer"
                    >
                      Cancelar edición
                    </button>
                  </div>
                )}

                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={themeNameInput}
                    onChange={(e) => setThemeNameInput(e.target.value)}
                    placeholder="Nombre del tema (ej. Dorado Navideño)"
                    maxLength={40}
                    className="flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSaveOrUpdateCustomTheme}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-fg hover:opacity-90 transition cursor-pointer shrink-0"
                  >
                    {editingThemeId ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Actualizar tema
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5" />
                        Guardar en mis temas
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Saved Custom Themes List (Apply / Edit / Delete) */}
              {draft.savedCustomThemes.length > 0 && (
                <div className="space-y-2 border-t border-border/60 pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-fg">
                    Mis temas guardados ({draft.savedCustomThemes.length})
                  </p>
                  <div className="grid gap-2">
                    {draft.savedCustomThemes.map((saved) => {
                      const isEditingThis = editingThemeId === saved.id;
                      const swatches = [
                        saved.background,
                        saved.surface,
                        saved.primary,
                        saved.accent,
                        saved.foreground,
                      ].filter(Boolean) as string[];

                      return (
                        <div
                          key={saved.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 transition ${
                            isEditingThis
                              ? "border-accent bg-accent/15 ring-1 ring-accent/30"
                              : "border-border bg-surface hover:border-accent/50"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleApplySavedTheme(saved)}
                            className="flex flex-1 items-center justify-between gap-2 text-left min-w-0 cursor-pointer"
                          >
                            <div className="min-w-0">
                              <span className="block truncate text-xs font-semibold text-fg">
                                {saved.name}
                              </span>
                              {(saved.font_pairing || saved.border_radius) && (
                                <span className="block truncate text-[10px] text-muted-fg">
                                  {saved.font_pairing
                                    ? FONT_PAIRINGS[saved.font_pairing]?.name
                                    : ""}
                                  {saved.font_pairing && saved.border_radius
                                    ? " · "
                                    : ""}
                                  {saved.border_radius
                                    ? BORDER_RADIUS_STYLES[saved.border_radius]
                                        ?.name
                                    : ""}
                                </span>
                              )}
                            </div>
                            <span className="flex items-center gap-1 shrink-0">
                              {swatches.map((hex, idx) => (
                                <span
                                  key={`${saved.id}-${idx}`}
                                  data-keep-round="true"
                                  className="h-4 w-4 rounded-full border border-black/15"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </span>
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleStartEditSavedTheme(saved)}
                              title="Editar tema guardado"
                              className="rounded-lg p-1.5 text-muted-fg hover:bg-accent/10 hover:text-accent cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSavedTheme(saved.id)}
                              title="Eliminar tema guardado"
                              className="rounded-lg p-1.5 text-muted-fg hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 3. Typography & UI Interface Shape */}
          <div className="rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-5">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-accent">
                <Type className="h-3.5 w-3.5" />
                Tipografía y Estilo de Interfaz
              </div>
              <h2 className="mt-1 font-display text-2xl font-semibold text-fg">
                Fuentes y Forma de Componentes
              </h2>
            </div>

            {/* Font Pairings */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-fg">
                Combinación tipográfica
              </p>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {Object.values(FONT_PAIRINGS).map((fp) => {
                  const active = draft.fontPairing === fp.id;
                  return (
                    <button
                      key={fp.id}
                      type="button"
                      onClick={() =>
                        updateDraft({ fontPairing: fp.id }, true)
                      }
                      className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                        active
                          ? "border-accent bg-accent/10 ring-2 ring-accent/20"
                          : "border-border bg-bg/35 hover:border-accent/45"
                      }`}
                    >
                      <p
                        style={{ fontFamily: fp.displayFont }}
                        className="text-lg font-semibold text-fg leading-snug"
                      >
                        {fp.name}
                      </p>
                      <p
                        style={{ fontFamily: fp.sansFont }}
                        className="mt-0.5 text-[11px] text-muted-fg"
                      >
                        {fp.sampleLabel}
                      </p>
                      <p className="mt-1 text-[10px] text-muted-fg/80">
                        {fp.subtitle}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Border Radius Controls */}
            <div className="space-y-2 pt-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-fg">
                Forma de botones y tarjetas
              </p>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {Object.values(BORDER_RADIUS_STYLES).map((rad) => {
                  const active = draft.borderRadius === rad.id;
                  return (
                    <button
                      key={rad.id}
                      type="button"
                      onClick={() =>
                        updateDraft({ borderRadius: rad.id }, true)
                      }
                      className={`flex flex-col gap-2 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                        active
                          ? "border-accent bg-accent/10 ring-2 ring-accent/20"
                          : "border-border bg-bg/35 hover:border-accent/45"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          style={{ borderRadius: rad.cardRadius }}
                          className="h-6 w-8 border-2 border-accent bg-surface"
                        />
                        <span
                          style={{ borderRadius: rad.buttonRadius }}
                          className="bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-fg"
                        >
                          Botón
                        </span>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-fg">
                          {rad.name}
                        </p>
                        <p className="mt-0.5 text-[10px] text-muted-fg leading-snug">
                          {rad.description}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 4. Enhanced Seasonal Theme Studio */}
          <div className="rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-accent">
                  <Sparkles className="h-3.5 w-3.5" />
                  Ambientación por Temporada
                </div>
                <h2 className="mt-1 font-display text-2xl font-semibold text-fg">
                  Tema de Temporada (Vista Clienta)
                </h2>
                <p className="mt-1 text-xs text-muted-fg">
                  Activa efectos, programa fechas automáticas y personaliza la
                  cinta de anuncios para tus clientas.
                </p>
              </div>
              {draft.seasonalTheme !== "none" && seasonScheduleLabel && (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                    seasonScheduledNow
                      ? "border-emerald-500/40 bg-emerald-600/12 text-emerald-800"
                      : "border-amber-400 bg-amber-50 text-amber-900"
                  }`}
                >
                  <Calendar className="h-3 w-3" />
                  {seasonScheduleLabel}
                </span>
              )}
            </div>

            {/* Season Selector Grid */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              {Object.values(SEASONAL_THEMES).map((season) => {
                const selected = draft.seasonalTheme === season.id;
                return (
                  <button
                    key={season.id}
                    type="button"
                    onClick={() => updateDraft({ seasonalTheme: season.id })}
                    className={`flex flex-col gap-1 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                      selected
                        ? "border-accent bg-accent/10 ring-2 ring-accent/20"
                        : "border-border bg-bg/35 hover:border-accent/45"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-fg">
                        {season.emoji ? `${season.emoji} ` : ""}
                        {season.name}
                      </span>
                      <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-muted-fg">
                        {season.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-fg leading-snug">
                      {season.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {draft.seasonalTheme !== "none" && (
              <div className="space-y-4 rounded-2xl border border-accent/25 bg-bg/40 p-4">
                {/* Effect Intensity */}
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-fg">
                    Intensidad de efectos de temporada
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {Object.values(SEASONAL_INTENSITIES).map((lvl) => {
                      const active = draft.seasonalIntensity === lvl.id;
                      return (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() =>
                            updateDraft({ seasonalIntensity: lvl.id })
                          }
                          className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                            active
                              ? "border-accent bg-accent text-accent-fg shadow-2xs"
                              : "border-border bg-surface text-fg hover:border-accent/50"
                          }`}
                        >
                          <p className="text-xs font-semibold">{lvl.name}</p>
                          <p
                            className={`text-[10px] ${
                              active ? "opacity-90" : "text-muted-fg"
                            }`}
                          >
                            {lvl.count} destellos
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Automatic Start / End Dates */}
                <div className="space-y-2 border-t border-border/60 pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-fg">
                      Programación automática (opcional)
                    </p>
                    {(draft.seasonalStartDate || draft.seasonalEndDate) && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft({
                            seasonalStartDate: "",
                            seasonalEndDate: "",
                          })
                        }
                        className="text-[11px] underline text-muted-fg hover:text-fg cursor-pointer"
                      >
                        Quitar fechas
                      </button>
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-muted-fg">
                        Activar desde
                      </label>
                      <input
                        type="date"
                        value={draft.seasonalStartDate}
                        onChange={(e) =>
                          updateDraft({ seasonalStartDate: e.target.value })
                        }
                        className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-muted-fg">
                        Desactivar después de
                      </label>
                      <input
                        type="date"
                        min={draft.seasonalStartDate || undefined}
                        value={draft.seasonalEndDate}
                        onChange={(e) =>
                          updateDraft({ seasonalEndDate: e.target.value })
                        }
                        className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Announcement Ribbon Toggle + Custom Text + Dedicated Colors */}
                <div className="space-y-3 border-t border-border/60 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-fg">
                      Cinta superior de anuncios
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft({
                          seasonalBannerEnabled: !draft.seasonalBannerEnabled,
                        })
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        draft.seasonalBannerEnabled
                          ? "border-emerald-500/45 bg-emerald-600/12 text-emerald-800"
                          : "border-border bg-surface text-muted-fg"
                      }`}
                    >
                      {draft.seasonalBannerEnabled ? (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Cinta visible
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Cinta oculta (texto guardado)
                        </>
                      )}
                    </button>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] text-muted-fg">
                      Mensaje de la cinta (se conserva incluso si la ocultas)
                    </label>
                    <input
                      type="text"
                      value={draft.seasonalBannerText}
                      onChange={(e) =>
                        updateDraft({ seasonalBannerText: e.target.value })
                      }
                      placeholder={seasonMeta.defaultBanner}
                      maxLength={140}
                      className="w-full rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
                    />
                  </div>

                  {/* Dedicated Ribbon Colors */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 items-end">
                    <label className="space-y-1 text-[11px] text-muted-fg">
                      <span>Fondo de la cinta</span>
                      <input
                        type="color"
                        value={effectiveBannerBg}
                        onChange={(e) =>
                          updateDraft({ seasonalBannerBg: e.target.value })
                        }
                        className="h-9 w-full cursor-pointer rounded-lg border border-border bg-surface p-1"
                      />
                    </label>
                    <label className="space-y-1 text-[11px] text-muted-fg">
                      <span>Texto de la cinta</span>
                      <input
                        type="color"
                        value={effectiveBannerText}
                        onChange={(e) =>
                          updateDraft({
                            seasonalBannerTextColor: e.target.value,
                          })
                        }
                        className="h-9 w-full cursor-pointer rounded-lg border border-border bg-surface p-1"
                      />
                    </label>
                    {(draft.seasonalBannerBg ||
                      draft.seasonalBannerTextColor) && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft({
                            seasonalBannerBg: "",
                            seasonalBannerTextColor: "",
                          })
                        }
                        className="h-9 rounded-xl border border-border bg-surface px-3 text-xs font-medium text-muted-fg hover:text-fg cursor-pointer"
                      >
                        Usar color principal
                      </button>
                    )}
                  </div>

                  {draft.seasonalBannerEnabled && !contrastBanner.ok && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                      <span>
                        ⚠️ Bajo contraste en la cinta (
                        {contrastBanner.ratio.toFixed(1)}:1).
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft({
                            seasonalBannerTextColor:
                              pickReadableTextColor(effectiveBannerBg),
                          })
                        }
                        className="font-semibold underline cursor-pointer"
                      >
                        Ajustar texto
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* ==================== RIGHT COLUMN: REAL INTERACTIVE LIVE PREVIEW ==================== */}
        <div className="xl:col-span-5 xl:sticky xl:top-24 min-w-0">
          <div className="rounded-3xl border border-border bg-surface p-4 sm:p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                  Vista Previa en Vivo
                </p>
                <h3 className="font-display text-xl font-semibold text-fg">
                  Así lo verán tus clientas
                </h3>
              </div>
            </div>

            {renderLivePreviewCanvas(false)}

            {/* Save Bar Sticky Inside Preview Card on Desktop */}
            <div className="border-t border-border/70 pt-3">
              {isDirty ? (
                <div className="space-y-2">
                  <p className="text-center text-[11px] font-medium text-accent">
                    Tienes cambios pendientes por publicar
                  </p>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-6 py-3 text-sm font-semibold text-accent-fg shadow-sm hover:opacity-90 disabled:opacity-50 cursor-pointer"
                  >
                    {isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Guardar y publicar marca y tema
                  </button>
                </div>
              ) : (
                <p className="text-center text-xs text-muted-fg py-1">
                  Sin cambios pendientes por guardar
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Expanded Fullscreen Preview Modal */}
      {previewModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
          onClick={() => setPreviewModalOpen(false)}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-accent">
                  Vista Previa Ampliada
                </p>
                <h3 className="font-display text-2xl font-semibold text-fg">
                  Simulador de Vista Clienta
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="rounded-full p-2 text-muted-fg hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderLivePreviewCanvas(true)}
          </div>
        </div>
      )}
    </form>
  );
}
