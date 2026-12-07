"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import type { CSSProperties } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  Layers,
  Loader2,
  Monitor,
  Palette,
  Plus,
  RotateCcw,
  Save,
  Sliders,
  Smartphone,
  Snowflake,
  Sparkles,
  Star,
  Trash2,
  Type,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  getContrastGrade,
  getContrastRatio,
  pickReadableTextColor,
} from "@/lib/color-utils";
import { formatCurrency, formatDuration } from "@/lib/themes";
import { formatTime12h, formatWorkingDaysSummary } from "@/lib/availability";
import {
  BODY_FONT_OPTIONS,
  DEFAULT_NATURAL_SPA_CONFIG,
  EMPTY_SEMANTIC_OVERRIDES,
  HEADING_FONT_OPTIONS,
  MODULAR_TEMPLATE_PRESETS,
  SECTION_META,
  resolveActiveSeasonRule,
  resolveEditableThemeStudioConfig,
  resolveThemeStudioVariables,
  sanitizeThemeStudioConfig,
  type GalleryItem,
  type LandingSectionConfig,
  type SeasonalEffectType,
  type SocialLinkItem,
  type TestimonialItem,
  type ThemeSeasonRule,
  type ThemeSemanticOverrides,
  type ThemeStudioConfig,
} from "@/lib/theme-studio";
import { updateThemeStudioConfigAction } from "@/app/admin/actions";
import type { Service, SiteSettings } from "@/lib/types";

interface AdminModularThemeStudioProps {
  settings: SiteSettings;
  isDevEnvironment: boolean;
  sampleServices: Service[];
  onSettingsUpdated: (next: SiteSettings) => void;
  onNotify: (type: "success" | "error", message: string) => void;
}

type StudioSubTab = "palette" | "typography" | "sections" | "seasons";

const SEMANTIC_OVERRIDE_FIELDS: {
  key: keyof ThemeSemanticOverrides;
  label: string;
}[] = [
  { key: "background", label: "Fondo general" },
  { key: "surface", label: "Tarjetas / superficies" },
  { key: "surfaceMuted", label: "Superficie suave" },
  { key: "textPrimary", label: "Texto principal" },
  { key: "textSecondary", label: "Texto secundario" },
  { key: "primaryButtonBg", label: "Botón primario (fondo)" },
  { key: "primaryButtonText", label: "Botón primario (texto)" },
  { key: "headerBg", label: "Encabezado (fondo)" },
  { key: "headerText", label: "Encabezado (texto)" },
  { key: "border", label: "Bordes y líneas" },
  { key: "inputBg", label: "Campos de texto (fondo)" },
  { key: "inputBorder", label: "Campos de texto (borde)" },
  { key: "focusRing", label: "Anillo de enfoque" },
  { key: "footerBg", label: "Pie de página (fondo)" },
  { key: "footerText", label: "Pie de página (texto)" },
];

export function AdminModularThemeStudio({
  settings,
  isDevEnvironment,
  sampleServices,
  onSettingsUpdated,
  onNotify,
}: AdminModularThemeStudioProps) {
  const initialConfig = useMemo(
    () => resolveEditableThemeStudioConfig(settings, isDevEnvironment),
    [settings, isDevEnvironment]
  );

  const [draft, setDraft] = useState<ThemeStudioConfig>(initialConfig);
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() =>
    JSON.stringify(initialConfig)
  );
  const [subTab, setSubTab] = useState<StudioSubTab>("palette");
  const [previewDevice, setPreviewDevice] = useState<"mobile" | "desktop">(
    "mobile"
  );
  const [showAdvancedTokens, setShowAdvancedTokens] = useState(false);
  const [expandedSectionId, setExpandedSectionId] = useState<string | null>(
    "sec-hero"
  );
  const [previewSeasonId, setPreviewSeasonId] = useState<string>("auto");
  const [uploadingAsset, setUploadingAsset] = useState<string | null>(null);
  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const jsonInputRef = useRef<HTMLInputElement>(null);

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== savedSnapshot,
    [draft, savedSnapshot]
  );

  const isCurrentlyActive = useMemo(() => {
    if (settings.theme_studio_config && typeof settings.theme_studio_config === "object") {
      return Boolean(settings.theme_studio_config.enabled);
    }
    return isDevEnvironment;
  }, [settings.theme_studio_config, isDevEnvironment]);

  const previewSeason: ThemeSeasonRule | null = useMemo(() => {
    if (previewSeasonId === "none") return null;
    if (previewSeasonId === "auto") {
      return resolveActiveSeasonRule(draft, settings.studio_timezone);
    }
    return draft.seasons.find((s) => s.id === previewSeasonId) ?? null;
  }, [draft, previewSeasonId, settings.studio_timezone]);

  const previewVars = useMemo(
    () => resolveThemeStudioVariables(draft, previewSeason),
    [draft, previewSeason]
  );

  // Contrast checks for base palette
  const textOnBgRatio = useMemo(
    () => getContrastRatio(draft.colors.text, draft.colors.background),
    [draft.colors.text, draft.colors.background]
  );
  const textOnBgGrade = useMemo(
    () => getContrastGrade(textOnBgRatio),
    [textOnBgRatio]
  );
  const primaryFgAuto = useMemo(
    () => pickReadableTextColor(draft.colors.primary),
    [draft.colors.primary]
  );
  const primaryContrast = useMemo(
    () => getContrastRatio(primaryFgAuto, draft.colors.primary),
    [primaryFgAuto, draft.colors.primary]
  );

  const mainSampleServices = useMemo(
    () => sampleServices.filter((s) => s.category === "main" && s.is_active).slice(0, 3),
    [sampleServices]
  );
  const addonSampleServices = useMemo(
    () => sampleServices.filter((s) => s.category === "addon" && s.is_active).slice(0, 4),
    [sampleServices]
  );

  function persistConfig(nextConfig: ThemeStudioConfig, successMsg: string) {
    startTransition(async () => {
      const res = await updateThemeStudioConfigAction(nextConfig);
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      const normalized = sanitizeThemeStudioConfig(
        res.settings.theme_studio_config ?? nextConfig,
        res.settings
      );
      setDraft(normalized);
      setSavedSnapshot(JSON.stringify(normalized));
      onSettingsUpdated(res.settings);
      onNotify("success", successMsg);
    });
  }

  function handleToggleEnabled() {
    const nextEnabled = !isCurrentlyActive;
    setConfirmModal({
      title: nextEnabled
        ? "Activar Diseño Modular v2"
        : "Volver al diseño clásico anterior",
      description: nextEnabled
        ? "Tu portada y tema usarán la nueva arquitectura modular (paleta Natural Spa y secciones configurables). Puedes revertirlo cuando quieras con 1 clic."
        : "Se restaurará inmediatamente el diseño anterior de AMELIA Studio en este entorno sin perder tu borrador modular.",
      confirmLabel: nextEnabled ? "Activar diseño modular" : "Volver al diseño anterior",
      onConfirm: () => {
        const updated: ThemeStudioConfig = { ...draft, enabled: nextEnabled };
        persistConfig(
          updated,
          nextEnabled
            ? "Diseño Modular v2 activado correctamente."
            : "Has vuelto al diseño clásico anterior."
        );
      },
    });
  }

  function handleSaveDraft() {
    setConfirmModal({
      title: "Guardar cambios del Estudio Modular",
      description:
        "Se aplicarán los colores, tipografía, secciones y temporadas en este entorno. Producción no se verá afectada.",
      confirmLabel: "Guardar cambios",
      onConfirm: () => {
        persistConfig(
          draft,
          "Configuración del Estudio Modular guardada correctamente."
        );
      },
    });
  }

  function handleApplyTemplate(presetId: string) {
    const preset = MODULAR_TEMPLATE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setDraft((prev) => ({
      ...prev,
      templateId: preset.id,
      layoutStyle: preset.layoutStyle,
      colors: { ...preset.colors },
      semanticOverrides: { ...EMPTY_SEMANTIC_OVERRIDES },
      typography: { ...prev.typography, ...preset.typography },
      components: { ...prev.components, ...preset.components },
    }));
    onNotify(
      "success",
      `Plantilla "${preset.name}" cargada en el borrador. Guarda cambios para aplicarla.`
    );
  }

  function handleAutoFixContrast() {
    const fixedText = pickReadableTextColor(draft.colors.background);
    setDraft((prev) => ({
      ...prev,
      colors: {
        ...prev.colors,
        text: fixedText,
      },
    }));
    onNotify("success", "Contraste de texto ajustado automáticamente (WCAG AA/AAA).");
  }

  async function handleImportJson(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const sanitized = sanitizeThemeStudioConfig(
        {
          ...parsed,
          enabled: draft.enabled,
          // Keep existing gallery/testimonials if imported JSON doesn't include `content`
          content: parsed.content ?? draft.content,
        },
        settings
      );
      setDraft(sanitized);
      onNotify(
        "success",
        `Archivo "${file.name}" importado y saneado. Revisa la vista previa y guarda cambios.`
      );
    } catch {
      onNotify(
        "error",
        "No se pudo leer el archivo JSON. Verifica que tenga un formato válido."
      );
    } finally {
      if (jsonInputRef.current) jsonInputRef.current.value = "";
    }
  }

  function handleExportJson() {
    const blob = new Blob([JSON.stringify(draft, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `amelia-tema-${draft.templateId || "modular"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function uploadImageToBrandAssets(
    file: File,
    folder: "hero" | "gallery"
  ): Promise<string | null> {
    const allowed = new Set(["image/png", "image/jpeg", "image/webp"]);
    if (!allowed.has(file.type)) {
      onNotify("error", "Solo se permiten imágenes PNG, JPG o WEBP.");
      return null;
    }
    if (file.size > 2 * 1024 * 1024) {
      onNotify("error", "La imagen debe pesar máximo 2 MB.");
      return null;
    }
    setUploadingAsset(folder);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const safeExt = ["png", "jpg", "jpeg", "webp"].includes(ext) ? ext : "jpg";
      const filePath = `${folder}-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}.${safeExt}`;

      const { error } = await supabase.storage
        .from("brand-assets")
        .upload(filePath, file, { upsert: true, contentType: file.type });

      if (error) {
        onNotify("error", `Error subiendo imagen: ${error.message}`);
        return null;
      }

      const { data } = supabase.storage
        .from("brand-assets")
        .getPublicUrl(filePath);
      return data.publicUrl;
    } catch {
      onNotify("error", "No se pudo subir la imagen.");
      return null;
    } finally {
      setUploadingAsset(null);
    }
  }

  function moveSection(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= draft.sections.length) return;
    setDraft((prev) => {
      const copy = [...prev.sections];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return { ...prev, sections: copy };
    });
  }

  function updateSection(id: string, patch: Partial<LandingSectionConfig>) {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  }

  function addGalleryPhoto(imageUrl: string) {
    const newItem: GalleryItem = {
      id: `gal-${Date.now()}`,
      imageUrl,
      title: "Diseño AMELIA",
      category: "Manicuría",
    };
    setDraft((prev) => ({
      ...prev,
      content: {
        ...prev.content,
        galleryItems: [...prev.content.galleryItems, newItem],
      },
    }));
  }

  function addTestimonial() {
    const newItem: TestimonialItem = {
      id: `rev-${Date.now()}`,
      author: "Nueva clienta",
      service: "Manicuría",
      quote: "Excelente atención y acabado impecable.",
      rating: 5,
    };
    setDraft((prev) => ({
      ...prev,
      content: {
        ...prev.content,
        testimonials: [...prev.content.testimonials, newItem],
      },
    }));
  }

  function addSocialLink() {
    const newItem: SocialLinkItem = {
      id: `soc-${Date.now()}`,
      platform: "instagram",
      label: "Instagram",
      handle: "@ameliastudio",
      url: "",
    };
    setDraft((prev) => ({
      ...prev,
      content: {
        ...prev.content,
        socialLinks: [...prev.content.socialLinks, newItem],
      },
    }));
  }

  function addSeasonRule() {
    const newRule: ThemeSeasonRule = {
      id: `season-${Date.now()}`,
      name: "Nueva temporada",
      enabled: false,
      startDate: "2026-05-01",
      endDate: "2026-05-31",
      repeatAnnually: true,
      priority: 10,
      bannerText: "✦ Edición especial de temporada · Agenda tu cita ✦",
      bannerImageUrl: "",
      keepBasePalette: true,
      palette: {
        primary: draft.colors.primary,
        accent: draft.colors.accent,
        background: draft.colors.background,
      },
      effect: "sparkles",
      effectIntensity: 40,
    };
    setDraft((prev) => ({
      ...prev,
      seasons: [...prev.seasons, newRule],
    }));
  }

  function updateSeasonRule(id: string, patch: Partial<ThemeSeasonRule>) {
    setDraft((prev) => ({
      ...prev,
      seasons: prev.seasons.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));
  }

  return (
    <div className="space-y-5">
      {/* Top Status & 1-Click Rollback Banner */}
      <div className="rounded-3xl border border-border bg-surface p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isCurrentlyActive
                    ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                    : "bg-surface-muted text-muted-fg border border-border"
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    isCurrentlyActive ? "bg-emerald-600" : "bg-muted-fg"
                  }`}
                />
                {isCurrentlyActive
                  ? "Diseño Modular v2 activo"
                  : "Diseño Clásico anterior activo"}
              </span>
              {isDevEnvironment && (
                <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                  Aislado en dev-main (Producción intacta)
                </span>
              )}
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-semibold text-fg">
              Estudio de Marca &amp; Portada Modular
            </h2>
            <p className="text-xs sm:text-sm text-muted-fg">
              Personaliza paleta, tipografía, secciones de portada y temporadas
              automáticas. Puedes volver al diseño anterior en cualquier momento
              con un clic.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isPending}
              onClick={handleToggleEnabled}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-semibold transition cursor-pointer disabled:opacity-50 ${
                isCurrentlyActive
                  ? "border border-border bg-surface-muted text-fg hover:bg-rose-50 hover:text-rose-800 hover:border-rose-300"
                  : "bg-primary text-primary-fg hover:opacity-90"
              }`}
            >
              {isCurrentlyActive ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5" />
                  Volver al diseño anterior
                </>
              ) : (
                <>
                  <Sparkles className="h-3.5 w-3.5" />
                  Activar Diseño Modular
                </>
              )}
            </button>
          </div>
        </div>

        {/* Templates + JSON Import/Export Toolbar */}
        <div className="mt-4 flex flex-col gap-3 border-t border-border/70 pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-fg mr-1">
              Plantillas:
            </span>
            {MODULAR_TEMPLATE_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleApplyTemplate(preset.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition cursor-pointer ${
                  draft.templateId === preset.id
                    ? "border-accent bg-accent/15 text-fg font-semibold"
                    : "border-border bg-bg/60 text-muted-fg hover:border-accent/50 hover:text-fg"
                }`}
              >
                <span
                  className="h-2.5 w-2.5 rounded-full border border-black/15"
                  style={{ backgroundColor: preset.colors.primary }}
                />
                {preset.name}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={jsonInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => handleImportJson(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-bg/70 px-3 py-1.5 text-xs font-medium text-fg hover:border-accent transition cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-accent" />
              Importar JSON
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-bg/70 px-3 py-1.5 text-xs font-medium text-fg hover:border-accent transition cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-accent" />
              Exportar JSON
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft({
                  ...DEFAULT_NATURAL_SPA_CONFIG,
                  enabled: draft.enabled,
                  brand: {
                    ...DEFAULT_NATURAL_SPA_CONFIG.brand,
                    name: settings.brand_name || "AMELIA",
                    logoUrl: settings.logo_url || "/amelia-logo.jpg",
                  },
                });
                onNotify("success", "Restablecido a Natural Spa por defecto.");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-bg/70 px-3 py-1.5 text-xs font-medium text-muted-fg hover:text-fg transition cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Natural Spa
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Controls (Left) + Live Mobile/Desktop Preview (Right) */}
      <div className="grid gap-6 xl:grid-cols-12 items-start">
        {/* LEFT COLUMN: 4 Sub-Tabs */}
        <div className="xl:col-span-7 space-y-4 min-w-0">
          {/* Sub-Tab Selector */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-surface p-1.5 sm:grid-cols-4">
            {[
              { id: "palette" as const, label: "Paleta y Marca", icon: Palette },
              { id: "typography" as const, label: "Tipografía", icon: Type },
              { id: "sections" as const, label: "Secciones", icon: Layers },
              { id: "seasons" as const, label: "Temporadas", icon: Snowflake },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = subTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSubTab(tab.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? "bg-primary text-primary-fg shadow-2xs"
                      : "text-muted-fg hover:bg-surface-muted hover:text-fg"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* SUB-TAB 1: PALETTE & BRAND */}
          {subTab === "palette" && (
            <div className="space-y-4 rounded-3xl border border-border bg-surface p-4 sm:p-6">
              {/* Brand identity */}
              <div className="space-y-3">
                <h3 className="font-display text-lg font-semibold text-fg">
                  Identidad en la portada
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">Nombre de marca</span>
                    <input
                      type="text"
                      value={draft.brand.name}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          brand: { ...p.brand, name: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-bg/60 px-3 py-2 text-sm text-fg"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">Eslogan / subtítulo</span>
                    <input
                      type="text"
                      value={draft.brand.tagline}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          brand: { ...p.brand, tagline: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-bg/60 px-3 py-2 text-sm text-fg"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-medium text-muted-fg">Forma del logo:</span>
                    {(["square", "rounded", "circle"] as const).map((shape) => (
                      <button
                        key={shape}
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, logoShape: shape },
                          }))
                        }
                        className={`rounded-lg border px-2.5 py-1 text-xs font-medium cursor-pointer ${
                          draft.brand.logoShape === shape
                            ? "border-accent bg-accent/15 text-fg"
                            : "border-border text-muted-fg"
                        }`}
                      >
                        {shape === "square"
                          ? "Cuadrado"
                          : shape === "rounded"
                          ? "Suave"
                          : "Circular"}
                      </button>
                    ))}
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-fg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draft.brand.showTaglineInHeader}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          brand: {
                            ...p.brand,
                            showTaglineInHeader: e.target.checked,
                          },
                        }))
                      }
                      className="rounded border-border accent-accent"
                    />
                    Mostrar eslogan en encabezado
                  </label>
                </div>

                {/* Optional Hero Image upload */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-bg/50 p-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-fg">
                      Imagen destacada de portada (opcional)
                    </p>
                    <p className="text-[11px] text-muted-fg">
                      Si está vacía, la portada dividida muestra una tarjeta elegante con tus servicios destacados.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <label className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:border-accent cursor-pointer">
                      {uploadingAsset === "hero" ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="h-3.5 w-3.5 text-accent" />
                      )}
                      Subir foto
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const url = await uploadImageToBrandAssets(file, "hero");
                          if (url) {
                            setDraft((p) => ({
                              ...p,
                              brand: { ...p.brand, heroImageUrl: url },
                            }));
                            onNotify("success", "Imagen de portada cargada.");
                          }
                          e.target.value = "";
                        }}
                      />
                    </label>
                    {draft.brand.heroImageUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            brand: { ...p.brand, heroImageUrl: "" },
                          }))
                        }
                        className="rounded-xl border border-border px-2.5 py-1.5 text-xs text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* 5 Base Colors */}
              <div className="space-y-3 border-t border-border/70 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-semibold text-fg">
                    Paleta base (5 colores)
                  </h3>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        textOnBgGrade.ok
                          ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                          : "bg-amber-50 text-amber-800 border border-amber-200"
                      }`}
                    >
                      Contraste {textOnBgRatio.toFixed(1)}:1 · {textOnBgGrade.level}
                    </span>
                    {!textOnBgGrade.ok && (
                      <button
                        type="button"
                        onClick={handleAutoFixContrast}
                        className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent-fg cursor-pointer"
                      >
                        <Wand2 className="h-3 w-3" />
                        Corregir
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {(
                    [
                      { key: "background", label: "Fondo" },
                      { key: "surface", label: "Tarjetas" },
                      { key: "text", label: "Texto" },
                      { key: "primary", label: "Primario (botones)" },
                      { key: "accent", label: "Acento decorativo" },
                    ] as const
                  ).map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center gap-2.5 rounded-xl border border-border bg-bg/50 p-2.5"
                    >
                      <input
                        type="color"
                        value={draft.colors[item.key]}
                        onChange={(e) =>
                          setDraft((p) => ({
                            ...p,
                            colors: {
                              ...p.colors,
                              [item.key]: e.target.value.toUpperCase(),
                            },
                          }))
                        }
                        className="h-9 w-9 shrink-0 cursor-pointer rounded-lg border border-border bg-transparent p-0.5"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold text-fg truncate">
                          {item.label}
                        </p>
                        <input
                          type="text"
                          value={draft.colors[item.key]}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (/^#[0-9a-fA-F]{0,6}$/.test(val)) {
                              setDraft((p) => ({
                                ...p,
                                colors: { ...p.colors, [item.key]: val },
                              }));
                            }
                          }}
                          className="mt-0.5 w-full bg-transparent font-mono text-xs text-muted-fg focus:outline-none"
                        />
                      </div>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-muted-fg">
                  Contraste automático de texto sobre botón primario:{" "}
                  <strong className="text-fg">{primaryContrast.toFixed(1)}:1</strong>.
                </p>
              </div>

              {/* Collapsible 19 Semantic Overrides */}
              <div className="border-t border-border/70 pt-4">
                <button
                  type="button"
                  onClick={() => setShowAdvancedTokens((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-left text-xs font-semibold text-fg hover:border-accent/50 transition cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2">
                    <Sliders className="h-3.5 w-3.5 text-accent" />
                    Ajustes avanzados de color (opcional)
                  </span>
                  {showAdvancedTokens ? (
                    <ChevronUp className="h-4 w-4 text-muted-fg" />
                  ) : (
                    <ChevronDown className="h-4 w-4 text-muted-fg" />
                  )}
                </button>

                {showAdvancedTokens && (
                  <div className="mt-3 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] text-muted-fg">
                        Solo sobreescribe los elementos que quieras diferenciar de la paleta base.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            semanticOverrides: { ...EMPTY_SEMANTIC_OVERRIDES },
                          }))
                        }
                        className="text-[11px] font-semibold text-accent hover:underline cursor-pointer"
                      >
                        Limpiar todos
                      </button>
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                      {SEMANTIC_OVERRIDE_FIELDS.map(({ key, label }) => {
                        const val = draft.semanticOverrides[key];
                        return (
                          <div
                            key={key}
                            className="flex items-center justify-between gap-2 rounded-xl border border-border bg-bg/40 px-2.5 py-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="color"
                                value={val || draft.colors.primary}
                                onChange={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    semanticOverrides: {
                                      ...p.semanticOverrides,
                                      [key]: e.target.value.toUpperCase(),
                                    },
                                  }))
                                }
                                className="h-6 w-6 shrink-0 cursor-pointer rounded border border-border"
                              />
                              <span className="text-[11px] text-fg truncate">
                                {label}
                              </span>
                            </div>
                            {val ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setDraft((p) => ({
                                    ...p,
                                    semanticOverrides: {
                                      ...p.semanticOverrides,
                                      [key]: null,
                                    },
                                  }))
                                }
                                title="Usar valor automático"
                                className="text-muted-fg hover:text-rose-700 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            ) : (
                              <span className="text-[10px] text-muted-fg">Auto</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUB-TAB 2: TYPOGRAPHY & COMPONENTS */}
          {subTab === "typography" && (
            <div className="space-y-5 rounded-3xl border border-border bg-surface p-4 sm:p-6">
              <div className="space-y-3">
                <h3 className="font-display text-lg font-semibold text-fg">
                  Tipografía
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">Fuente de títulos</span>
                    <select
                      value={draft.typography.headingFont}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          typography: { ...p.typography, headingFont: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-bg/60 px-3 py-2 text-sm text-fg"
                    >
                      {HEADING_FONT_OPTIONS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label} — {f.vibe}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">Fuente de textos</span>
                    <select
                      value={draft.typography.bodyFont}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          typography: { ...p.typography, bodyFont: e.target.value },
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-bg/60 px-3 py-2 text-sm text-fg"
                    >
                      {BODY_FONT_OPTIONS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label} — {f.vibe}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">
                      Tamaño base ({draft.typography.baseSizePx}px)
                    </span>
                    <input
                      type="range"
                      min={13}
                      max={18}
                      value={draft.typography.baseSizePx}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          typography: {
                            ...p.typography,
                            baseSizePx: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full accent-accent"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">Peso de títulos</span>
                    <select
                      value={draft.typography.headingWeight}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          typography: {
                            ...p.typography,
                            headingWeight: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-bg/60 px-3 py-1.5 text-xs text-fg"
                    >
                      <option value={400}>Regular (400)</option>
                      <option value={500}>Medio (500)</option>
                      <option value={600}>Seminegrita (600)</option>
                      <option value={700}>Negrita (700)</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">Interlineado</span>
                    <select
                      value={draft.typography.lineHeight}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          typography: {
                            ...p.typography,
                            lineHeight: e.target.value as "compact" | "normal" | "relaxed",
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-bg/60 px-3 py-1.5 text-xs text-fg"
                    >
                      <option value="compact">Compacto</option>
                      <option value="normal">Normal</option>
                      <option value="relaxed">Relajado (Spa)</option>
                    </select>
                  </label>
                </div>
              </div>

              <div className="space-y-3 border-t border-border/70 pt-4">
                <h3 className="font-display text-lg font-semibold text-fg">
                  Formas, sombras y espaciado
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">
                      Radio botones ({draft.components.buttonRadiusPx}px)
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={32}
                      value={Math.min(32, draft.components.buttonRadiusPx)}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          components: {
                            ...p.components,
                            buttonRadiusPx: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full accent-accent"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">
                      Radio tarjetas ({draft.components.cardRadiusPx}px)
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={32}
                      value={draft.components.cardRadiusPx}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          components: {
                            ...p.components,
                            cardRadiusPx: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full accent-accent"
                    />
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">
                      Radio campos ({draft.components.inputRadiusPx}px)
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      value={draft.components.inputRadiusPx}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          components: {
                            ...p.components,
                            inputRadiusPx: Number(e.target.value),
                          },
                        }))
                      }
                      className="w-full accent-accent"
                    />
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">Sombra</span>
                    <select
                      value={draft.components.shadowDepth}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          components: {
                            ...p.components,
                            shadowDepth: e.target.value as "none" | "soft" | "elevated",
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-bg/60 px-3 py-1.5 text-xs text-fg"
                    >
                      <option value="none">Sin sombra</option>
                      <option value="soft">Suave</option>
                      <option value="elevated">Elevada</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">Aire en tarjetas</span>
                    <select
                      value={draft.components.cardPadding}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          components: {
                            ...p.components,
                            cardPadding: e.target.value as "compact" | "normal" | "spacious",
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-bg/60 px-3 py-1.5 text-xs text-fg"
                    >
                      <option value="compact">Compacto</option>
                      <option value="normal">Normal</option>
                      <option value="spacious">Amplio (Spa)</option>
                    </select>
                  </label>
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">Efecto hover</span>
                    <select
                      value={draft.components.hoverEffect}
                      onChange={(e) =>
                        setDraft((p) => ({
                          ...p,
                          components: {
                            ...p.components,
                            hoverEffect: e.target.value as "none" | "subtle" | "lift",
                          },
                        }))
                      }
                      className="w-full rounded-xl border border-border bg-bg/60 px-3 py-1.5 text-xs text-fg"
                    >
                      <option value="none">Ninguno</option>
                      <option value="subtle">Sutil</option>
                      <option value="lift">Elevación</option>
                    </select>
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* SUB-TAB 3: SECTIONS & CONTENT */}
          {subTab === "sections" && (
            <div className="space-y-3 rounded-3xl border border-border bg-surface p-4 sm:p-6">
              <div>
                <h3 className="font-display text-lg font-semibold text-fg">
                  Bloques de tu página de inicio
                </h3>
                <p className="text-xs text-muted-fg">
                  Activa, oculta, cambia el orden o edita textos, fotos de galería y reseñas.
                </p>
              </div>

              <div className="space-y-2">
                {draft.sections.map((section, idx) => {
                  const meta = SECTION_META[section.type];
                  const isOpen = expandedSectionId === section.id;

                  return (
                    <div
                      key={section.id}
                      className={`rounded-2xl border transition ${
                        section.visible
                          ? "border-border bg-bg/50"
                          : "border-border/60 bg-bg/20 opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 p-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() =>
                              updateSection(section.id, { visible: !section.visible })
                            }
                            title={section.visible ? "Ocultar sección" : "Mostrar sección"}
                            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition cursor-pointer ${
                              section.visible
                                ? "border-emerald-300 bg-emerald-50 text-emerald-700"
                                : "border-border bg-surface text-muted-fg"
                            }`}
                          >
                            {section.visible ? (
                              <Eye className="h-3.5 w-3.5" />
                            ) : (
                              <EyeOff className="h-3.5 w-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSectionId(isOpen ? null : section.id)
                            }
                            className="min-w-0 text-left cursor-pointer"
                          >
                            <p className="text-xs sm:text-sm font-semibold text-fg truncate">
                              {meta.label}
                            </p>
                            <p className="text-[11px] text-muted-fg truncate">
                              Estilo: {section.variant}
                            </p>
                          </button>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveSection(idx, -1)}
                            className="rounded-lg border border-border bg-surface p-1.5 text-muted-fg hover:text-fg disabled:opacity-30 cursor-pointer"
                            aria-label="Subir"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === draft.sections.length - 1}
                            onClick={() => moveSection(idx, 1)}
                            className="rounded-lg border border-border bg-surface p-1.5 text-muted-fg hover:text-fg disabled:opacity-30 cursor-pointer"
                            aria-label="Bajar"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSectionId(isOpen ? null : section.id)
                            }
                            className="rounded-lg border border-border bg-surface p-1.5 text-muted-fg hover:text-fg cursor-pointer"
                            aria-label="Editar sección"
                          >
                            {isOpen ? (
                              <ChevronUp className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5" />
                            )}
                          </button>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="space-y-3 border-t border-border/70 p-3.5 bg-surface/80 rounded-b-2xl">
                          <p className="text-[11px] text-muted-fg">
                            {meta.description}
                          </p>
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <label className="space-y-1 text-xs">
                              <span className="font-medium text-muted-fg">Variante visual</span>
                              <select
                                value={section.variant}
                                onChange={(e) =>
                                  updateSection(section.id, { variant: e.target.value })
                                }
                                className="w-full rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-xs text-fg"
                              >
                                {meta.variants.map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {v.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-1 text-xs">
                              <span className="font-medium text-muted-fg">Etiqueta / badge</span>
                              <input
                                type="text"
                                value={section.accentBadge}
                                onChange={(e) =>
                                  updateSection(section.id, { accentBadge: e.target.value })
                                }
                                className="w-full rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-xs text-fg"
                              />
                            </label>
                          </div>

                          <div className="grid gap-2.5 sm:grid-cols-2">
                            <label className="space-y-1 text-xs">
                              <span className="font-medium text-muted-fg">Título</span>
                              <input
                                type="text"
                                value={section.title}
                                onChange={(e) =>
                                  updateSection(section.id, { title: e.target.value })
                                }
                                className="w-full rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-xs text-fg"
                              />
                            </label>
                            <label className="space-y-1 text-xs">
                              <span className="font-medium text-muted-fg">Texto de botón (CTA)</span>
                              <input
                                type="text"
                                value={section.ctaLabel}
                                onChange={(e) =>
                                  updateSection(section.id, { ctaLabel: e.target.value })
                                }
                                className="w-full rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-xs text-fg"
                              />
                            </label>
                          </div>

                          <label className="block space-y-1 text-xs">
                            <span className="font-medium text-muted-fg">
                              Subtítulo / descripción
                            </span>
                            <textarea
                              rows={2}
                              value={section.subtitle}
                              onChange={(e) =>
                                updateSection(section.id, { subtitle: e.target.value })
                              }
                              className="w-full rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-xs text-fg"
                            />
                          </label>

                          {/* Inline Content Editor for Gallery */}
                          {section.type === "gallery" && (
                            <div className="space-y-2.5 border-t border-border/70 pt-3">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-fg">
                                  Fotos de la galería ({draft.content.galleryItems.length})
                                </span>
                                <label className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-[11px] font-semibold text-primary-fg cursor-pointer hover:opacity-90">
                                  {uploadingAsset === "gallery" ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <ImagePlus className="h-3.5 w-3.5" />
                                  )}
                                  Agregar foto
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp"
                                    className="hidden"
                                    onChange={async (e) => {
                                      const file = e.target.files?.[0];
                                      if (!file) return;
                                      const url = await uploadImageToBrandAssets(
                                        file,
                                        "gallery"
                                      );
                                      if (url) {
                                        addGalleryPhoto(url);
                                        onNotify("success", "Foto agregada a la galería.");
                                      }
                                      e.target.value = "";
                                    }}
                                  />
                                </label>
                              </div>

                              {draft.content.galleryItems.length > 0 && (
                                <div className="grid gap-2 sm:grid-cols-2">
                                  {draft.content.galleryItems.map((item) => (
                                    <div
                                      key={item.id}
                                      className="flex items-center gap-2 rounded-xl border border-border bg-bg/60 p-2"
                                    >
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={item.imageUrl}
                                        alt={item.title}
                                        className="h-12 w-12 shrink-0 rounded-lg object-cover"
                                      />
                                      <div className="min-w-0 flex-1 space-y-1">
                                        <input
                                          type="text"
                                          value={item.title}
                                          onChange={(e) =>
                                            setDraft((p) => ({
                                              ...p,
                                              content: {
                                                ...p.content,
                                                galleryItems: p.content.galleryItems.map(
                                                  (g) =>
                                                    g.id === item.id
                                                      ? { ...g, title: e.target.value }
                                                      : g
                                                ),
                                              },
                                            }))
                                          }
                                          className="w-full rounded border border-border bg-surface px-1.5 py-0.5 text-[11px]"
                                        />
                                        <input
                                          type="text"
                                          value={item.category}
                                          onChange={(e) =>
                                            setDraft((p) => ({
                                              ...p,
                                              content: {
                                                ...p.content,
                                                galleryItems: p.content.galleryItems.map(
                                                  (g) =>
                                                    g.id === item.id
                                                      ? { ...g, category: e.target.value }
                                                      : g
                                                ),
                                              },
                                            }))
                                          }
                                          placeholder="Categoría"
                                          className="w-full rounded border border-border bg-surface px-1.5 py-0.5 text-[10px] text-muted-fg"
                                        />
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setDraft((p) => ({
                                            ...p,
                                            content: {
                                              ...p.content,
                                              galleryItems:
                                                p.content.galleryItems.filter(
                                                  (g) => g.id !== item.id
                                                ),
                                            },
                                          }))
                                        }
                                        className="p-1 text-muted-fg hover:text-rose-700 cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Inline Content Editor for Testimonials */}
                          {section.type === "testimonials" && (
                            <div className="space-y-2 border-t border-border/70 pt-3">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-fg">
                                  Reseñas ({draft.content.testimonials.length})
                                </span>
                                <button
                                  type="button"
                                  onClick={addTestimonial}
                                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1 text-[11px] font-semibold text-fg hover:border-accent cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" />
                                  Agregar reseña
                                </button>
                              </div>
                              {draft.content.testimonials.map((t) => (
                                <div
                                  key={t.id}
                                  className="space-y-1.5 rounded-xl border border-border bg-bg/50 p-2.5"
                                >
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      value={t.author}
                                      placeholder="Nombre"
                                      onChange={(e) =>
                                        setDraft((p) => ({
                                          ...p,
                                          content: {
                                            ...p.content,
                                            testimonials: p.content.testimonials.map((x) =>
                                              x.id === t.id
                                                ? { ...x, author: e.target.value }
                                                : x
                                            ),
                                          },
                                        }))
                                      }
                                      className="flex-1 rounded-lg border border-border bg-surface px-2 py-1 text-xs"
                                    />
                                    <input
                                      type="text"
                                      value={t.service}
                                      placeholder="Servicio"
                                      onChange={(e) =>
                                        setDraft((p) => ({
                                          ...p,
                                          content: {
                                            ...p.content,
                                            testimonials: p.content.testimonials.map((x) =>
                                              x.id === t.id
                                                ? { ...x, service: e.target.value }
                                                : x
                                            ),
                                          },
                                        }))
                                      }
                                      className="flex-1 rounded-lg border border-border bg-surface px-2 py-1 text-xs"
                                    />
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setDraft((p) => ({
                                          ...p,
                                          content: {
                                            ...p.content,
                                            testimonials: p.content.testimonials.filter(
                                              (x) => x.id !== t.id
                                            ),
                                          },
                                        }))
                                      }
                                      className="p-1 text-muted-fg hover:text-rose-700 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                  <textarea
                                    rows={2}
                                    value={t.quote}
                                    onChange={(e) =>
                                      setDraft((p) => ({
                                        ...p,
                                        content: {
                                          ...p.content,
                                          testimonials: p.content.testimonials.map((x) =>
                                            x.id === t.id
                                              ? { ...x, quote: e.target.value }
                                              : x
                                          ),
                                        },
                                      }))
                                    }
                                    className="w-full rounded-lg border border-border bg-surface px-2 py-1 text-xs"
                                  />
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Inline Content Editor for Location */}
                          {section.type === "location" && (
                            <div className="grid gap-2 border-t border-border/70 pt-3 sm:grid-cols-2">
                              <input
                                type="text"
                                placeholder="Dirección"
                                value={draft.content.location.address}
                                onChange={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    content: {
                                      ...p.content,
                                      location: {
                                        ...p.content.location,
                                        address: e.target.value,
                                      },
                                    },
                                  }))
                                }
                                className="rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-xs"
                              />
                              <input
                                type="text"
                                placeholder="Barrio / sector"
                                value={draft.content.location.neighborhood}
                                onChange={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    content: {
                                      ...p.content,
                                      location: {
                                        ...p.content.location,
                                        neighborhood: e.target.value,
                                      },
                                    },
                                  }))
                                }
                                className="rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-xs"
                              />
                              <input
                                type="text"
                                placeholder="Ciudad"
                                value={draft.content.location.city}
                                onChange={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    content: {
                                      ...p.content,
                                      location: {
                                        ...p.content.location,
                                        city: e.target.value,
                                      },
                                    },
                                  }))
                                }
                                className="rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-xs"
                              />
                              <input
                                type="url"
                                placeholder="Enlace Google Maps (https://...)"
                                value={draft.content.location.mapsUrl}
                                onChange={(e) =>
                                  setDraft((p) => ({
                                    ...p,
                                    content: {
                                      ...p.content,
                                      location: {
                                        ...p.content.location,
                                        mapsUrl: e.target.value,
                                      },
                                    },
                                  }))
                                }
                                className="rounded-xl border border-border bg-bg/60 px-2.5 py-1.5 text-xs"
                              />
                            </div>
                          )}

                          {/* Inline Content Editor for Social */}
                          {section.type === "social" && (
                            <div className="space-y-2 border-t border-border/70 pt-3">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-fg">
                                  Redes sociales
                                </span>
                                <button
                                  type="button"
                                  onClick={addSocialLink}
                                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-bg px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                                >
                                  <Plus className="h-3 w-3" />
                                  Agregar red
                                </button>
                              </div>
                              {draft.content.socialLinks.map((soc) => (
                                <div
                                  key={soc.id}
                                  className="grid gap-1.5 sm:grid-cols-12 items-center"
                                >
                                  <select
                                    value={soc.platform}
                                    onChange={(e) =>
                                      setDraft((p) => ({
                                        ...p,
                                        content: {
                                          ...p.content,
                                          socialLinks: p.content.socialLinks.map((x) =>
                                            x.id === soc.id
                                              ? {
                                                  ...x,
                                                  platform: e.target
                                                    .value as SocialLinkItem["platform"],
                                                }
                                              : x
                                          ),
                                        },
                                      }))
                                    }
                                    className="sm:col-span-3 rounded-lg border border-border bg-bg/60 px-2 py-1 text-xs"
                                  >
                                    <option value="instagram">Instagram</option>
                                    <option value="whatsapp">WhatsApp</option>
                                    <option value="tiktok">TikTok</option>
                                    <option value="facebook">Facebook</option>
                                    <option value="web">Web</option>
                                  </select>
                                  <input
                                    type="text"
                                    placeholder="@usuario"
                                    value={soc.handle}
                                    onChange={(e) =>
                                      setDraft((p) => ({
                                        ...p,
                                        content: {
                                          ...p.content,
                                          socialLinks: p.content.socialLinks.map((x) =>
                                            x.id === soc.id
                                              ? { ...x, handle: e.target.value }
                                              : x
                                          ),
                                        },
                                      }))
                                    }
                                    className="sm:col-span-3 rounded-lg border border-border bg-bg/60 px-2 py-1 text-xs"
                                  />
                                  <input
                                    type="url"
                                    placeholder="https://..."
                                    value={soc.url}
                                    onChange={(e) =>
                                      setDraft((p) => ({
                                        ...p,
                                        content: {
                                          ...p.content,
                                          socialLinks: p.content.socialLinks.map((x) =>
                                            x.id === soc.id
                                              ? { ...x, url: e.target.value }
                                              : x
                                          ),
                                        },
                                      }))
                                    }
                                    className="sm:col-span-5 rounded-lg border border-border bg-bg/60 px-2 py-1 text-xs"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDraft((p) => ({
                                        ...p,
                                        content: {
                                          ...p.content,
                                          socialLinks: p.content.socialLinks.filter(
                                            (x) => x.id !== soc.id
                                          ),
                                        },
                                      }))
                                    }
                                    className="sm:col-span-1 p-1 text-muted-fg hover:text-rose-700 cursor-pointer"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* SUB-TAB 4: RECURRING SCHEDULED SEASONS */}
          {subTab === "seasons" && (
            <div className="space-y-4 rounded-3xl border border-border bg-surface p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-lg font-semibold text-fg">
                    Temporadas programadas
                  </h3>
                  <p className="text-xs text-muted-fg">
                    Activa múltiples campañas recurrentes al año (Navidad, San Valentín, Madres) con prioridad automática.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={addSeasonRule}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-fg hover:opacity-90 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Nueva temporada
                </button>
              </div>

              <div className="space-y-3">
                {draft.seasons.map((season) => (
                  <div
                    key={season.id}
                    className="space-y-3 rounded-2xl border border-border bg-bg/50 p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-fg cursor-pointer">
                          <input
                            type="checkbox"
                            checked={season.enabled}
                            onChange={(e) =>
                              updateSeasonRule(season.id, {
                                enabled: e.target.checked,
                              })
                            }
                            className="rounded accent-accent"
                          />
                          <span>{season.enabled ? "Activa" : "Inactiva"}</span>
                        </label>
                        <input
                          type="text"
                          value={season.name}
                          onChange={(e) =>
                            updateSeasonRule(season.id, { name: e.target.value })
                          }
                          className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-semibold text-fg"
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewSeasonId(season.id)}
                          className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-medium text-accent hover:border-accent cursor-pointer"
                        >
                          Previsualizar
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft((p) => ({
                              ...p,
                              seasons: p.seasons.filter((r) => r.id !== season.id),
                            }))
                          }
                          className="p-1 text-muted-fg hover:text-rose-700 cursor-pointer"
                          title="Eliminar temporada"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-3">
                      <label className="space-y-1 text-[11px]">
                        <span className="text-muted-fg">Inicio</span>
                        <input
                          type="date"
                          value={season.startDate}
                          onChange={(e) =>
                            updateSeasonRule(season.id, { startDate: e.target.value })
                          }
                          className="w-full rounded-lg border border-border bg-surface px-2 py-1 text-xs"
                        />
                      </label>
                      <label className="space-y-1 text-[11px]">
                        <span className="text-muted-fg">Fin</span>
                        <input
                          type="date"
                          value={season.endDate}
                          onChange={(e) =>
                            updateSeasonRule(season.id, { endDate: e.target.value })
                          }
                          className="w-full rounded-lg border border-border bg-surface px-2 py-1 text-xs"
                        />
                      </label>
                      <label className="space-y-1 text-[11px]">
                        <span className="text-muted-fg">Prioridad (1-100)</span>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={season.priority}
                          onChange={(e) =>
                            updateSeasonRule(season.id, {
                              priority: Number(e.target.value) || 10,
                            })
                          }
                          className="w-full rounded-lg border border-border bg-surface px-2 py-1 text-xs"
                        />
                      </label>
                    </div>

                    <input
                      type="text"
                      value={season.bannerText}
                      placeholder="Texto del cintillo superior de temporada"
                      onChange={(e) =>
                        updateSeasonRule(season.id, { bannerText: e.target.value })
                      }
                      className="w-full rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs"
                    />

                    <div className="flex flex-wrap items-center gap-4 text-xs">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={season.repeatAnnually}
                          onChange={(e) =>
                            updateSeasonRule(season.id, {
                              repeatAnnually: e.target.checked,
                            })
                          }
                          className="accent-accent"
                        />
                        Repetir cada año
                      </label>

                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(season.keepBasePalette)}
                          onChange={(e) =>
                            updateSeasonRule(season.id, {
                              keepBasePalette: e.target.checked,
                            })
                          }
                          className="accent-accent"
                        />
                        Mantener mi paleta base (solo cintillo y partículas)
                      </label>
                    </div>

                    <div className="grid gap-2.5 sm:grid-cols-2">
                      <label className="space-y-1 text-[11px]">
                        <span className="text-muted-fg">Efecto ambiental</span>
                        <select
                          value={season.effect}
                          onChange={(e) =>
                            updateSeasonRule(season.id, {
                              effect: e.target.value as SeasonalEffectType,
                            })
                          }
                          className="w-full rounded-lg border border-border bg-surface px-2 py-1 text-xs"
                        >
                          <option value="none">Sin partículas</option>
                          <option value="snow">Copos de nieve (❄)</option>
                          <option value="petals">Pétalos y corazones (✿)</option>
                          <option value="sparkles">Destellos dorados (✦)</option>
                          <option value="leaves">Hojas otoñales (❦)</option>
                        </select>
                      </label>
                      <label className="space-y-1 text-[11px]">
                        <span className="text-muted-fg">
                          Intensidad ({season.effectIntensity}%)
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={season.effectIntensity}
                          onChange={(e) =>
                            updateSeasonRule(season.id, {
                              effectIntensity: Number(e.target.value),
                            })
                          }
                          className="w-full accent-accent"
                        />
                      </label>
                    </div>

                    {!season.keepBasePalette && (
                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        {(["primary", "accent", "background"] as const).map((k) => (
                          <label
                            key={k}
                            className="inline-flex items-center gap-1.5 text-[11px] text-muted-fg"
                          >
                            <input
                              type="color"
                              value={season.palette[k]}
                              onChange={(e) =>
                                updateSeasonRule(season.id, {
                                  palette: {
                                    ...season.palette,
                                    [k]: e.target.value.toUpperCase(),
                                  },
                                })
                              }
                              className="h-6 w-6 cursor-pointer rounded border border-border"
                            />
                            {k === "primary"
                              ? "Primario"
                              : k === "accent"
                              ? "Acento"
                              : "Fondo"}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Dirty-State Save Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-3.5 shadow-xs">
            <div className="text-xs text-muted-fg">
              {isDirty ? (
                <span className="font-semibold text-accent">
                  Tienes cambios sin guardar en el borrador.
                </span>
              ) : (
                <span>Todos los cambios están sincronizados.</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              {isDirty && (
                <button
                  type="button"
                  onClick={() => setDraft(JSON.parse(savedSnapshot))}
                  className="rounded-xl border border-border px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
                >
                  Descartar
                </button>
              )}
              {isDirty && (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleSaveDraft}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Guardar diseño modular
                </button>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Sticky Interactive Mobile (375px) / Desktop Preview */}
        <div className="xl:col-span-5 xl:sticky xl:top-20 space-y-3 min-w-0">
          <div className="rounded-3xl border border-border bg-surface p-3.5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPreviewDevice("mobile")}
                  className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition ${
                    previewDevice === "mobile"
                      ? "bg-primary text-primary-fg"
                      : "bg-surface-muted text-muted-fg hover:text-fg"
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  Celular
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDevice("desktop")}
                  className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition ${
                    previewDevice === "desktop"
                      ? "bg-primary text-primary-fg"
                      : "bg-surface-muted text-muted-fg hover:text-fg"
                  }`}
                >
                  <Monitor className="h-3.5 w-3.5" />
                  Escritorio
                </button>
              </div>

              <select
                value={previewSeasonId}
                onChange={(e) => setPreviewSeasonId(e.target.value)}
                className="rounded-xl border border-border bg-bg/60 px-2.5 py-1 text-[11px] text-fg"
              >
                <option value="auto">Temporada: Automática (hoy)</option>
                <option value="none">Sin temporada (paleta base)</option>
                {draft.seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    Probar: {s.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Preview Viewport Frame */}
            <div className="flex justify-center overflow-hidden rounded-2xl border border-border bg-surface-muted/40 p-2 sm:p-3">
              <div
                style={
                  {
                    ...previewVars,
                    backgroundColor: "var(--bg)",
                    color: "var(--fg)",
                    fontFamily: "var(--font-sans-active)",
                  } as CSSProperties
                }
                className={`overflow-y-auto overflow-x-hidden border border-border shadow-md transition-all ${
                  previewDevice === "mobile"
                    ? "w-[320px] max-w-full h-[540px] rounded-[28px]"
                    : "w-full h-[540px] rounded-2xl"
                }`}
              >
                {/* Seasonal ribbon preview */}
                {previewSeason?.bannerText && (
                  <div
                    style={{
                      backgroundColor: "var(--primary)",
                      color: "var(--primary-fg)",
                    }}
                    className="px-3 py-1 text-center text-[10px] font-medium"
                  >
                    {previewSeason.bannerText}
                  </div>
                )}

                {/* Render visible sections faithfully in mini preview */}
                {draft.sections
                  .filter((s) => s.visible)
                  .map((sec) => {
                    if (sec.type === "announcement" && sec.title) {
                      return (
                        <div
                          key={sec.id}
                          style={{
                            backgroundColor:
                              sec.variant === "solid"
                                ? "var(--primary)"
                                : "var(--surface-muted)",
                            color:
                              sec.variant === "solid"
                                ? "var(--primary-fg)"
                                : "var(--fg)",
                          }}
                          className="px-3 py-1.5 text-center text-[10px]"
                        >
                          {sec.accentBadge && (
                            <span
                              style={{
                                backgroundColor: "var(--accent)",
                                color: "var(--accent-fg)",
                              }}
                              className="mr-1.5 rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
                            >
                              {sec.accentBadge}
                            </span>
                          )}
                          {sec.title}
                        </div>
                      );
                    }

                    if (sec.type === "header") {
                      return (
                        <div
                          key={sec.id}
                          style={{
                            backgroundColor: "var(--header-bg)",
                            color: "var(--header-text)",
                            borderColor: "var(--border)",
                          }}
                          className="flex items-center justify-between gap-2 border-b px-3.5 py-2.5"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={draft.brand.logoUrl || "/amelia-logo.jpg"}
                              alt=""
                              className={`h-7 w-7 object-cover shrink-0 ${
                                draft.brand.logoShape === "circle"
                                  ? "rounded-full"
                                  : draft.brand.logoShape === "square"
                                  ? "rounded-md"
                                  : "rounded-xl"
                              }`}
                            />
                            <span
                              style={{ fontFamily: "var(--font-display-active)" }}
                              className="text-sm font-semibold uppercase tracking-[0.16em] truncate"
                            >
                              {sec.title || draft.brand.name}
                            </span>
                          </div>
                          <span
                            style={{
                              backgroundColor: "var(--primary)",
                              color: "var(--primary-fg)",
                              borderRadius: "var(--ui-btn-radius)",
                            }}
                            className="shrink-0 px-2.5 py-1 text-[10px] font-semibold"
                          >
                            Reservar
                          </span>
                        </div>
                      );
                    }

                    if (sec.type === "hero") {
                      return (
                        <div key={sec.id} className="px-4 py-5 space-y-2.5">
                          {sec.accentBadge && (
                            <span
                              style={{
                                borderColor: "var(--border)",
                                backgroundColor: "var(--surface)",
                                color: "var(--accent)",
                              }}
                              className="inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-medium"
                            >
                              ✦ {sec.accentBadge}
                            </span>
                          )}
                          <h4
                            style={{
                              fontFamily: "var(--font-display-active)",
                              fontWeight: "var(--ui-heading-weight)",
                            }}
                            className="text-xl leading-tight"
                          >
                            {sec.title}
                          </h4>
                          <p
                            style={{ color: "var(--muted-fg)" }}
                            className="text-[11px] leading-relaxed"
                          >
                            {sec.subtitle}
                          </p>
                          <div className="flex flex-wrap gap-2 pt-1">
                            <span
                              style={{
                                backgroundColor: "var(--primary)",
                                color: "var(--primary-fg)",
                                borderRadius: "var(--ui-btn-radius)",
                              }}
                              className="px-3 py-1.5 text-[11px] font-semibold"
                            >
                              {sec.ctaLabel || "Reservar ahora"}
                            </span>
                          </div>
                        </div>
                      );
                    }

                    if (sec.type === "services") {
                      return (
                        <div
                          key={sec.id}
                          style={{
                            borderColor: "var(--border)",
                            backgroundColor: "var(--surface)",
                          }}
                          className="border-t px-4 py-4 space-y-2"
                        >
                          <p
                            style={{ fontFamily: "var(--font-display-active)" }}
                            className="text-base font-medium"
                          >
                            {sec.title}
                          </p>
                          <div className="space-y-1.5">
                            {mainSampleServices.map((svc) => (
                              <div
                                key={svc.id}
                                style={{
                                  borderColor: "var(--border)",
                                  borderRadius: "var(--ui-card-radius)",
                                  backgroundColor: "var(--bg)",
                                }}
                                className="flex items-center justify-between gap-2 border px-3 py-2"
                              >
                                <div className="min-w-0">
                                  <p className="text-[11px] font-semibold truncate">
                                    {svc.name}
                                  </p>
                                  <p
                                    style={{ color: "var(--muted-fg)" }}
                                    className="text-[10px]"
                                  >
                                    {formatDuration(svc.duration_minutes)}
                                  </p>
                                </div>
                                <span
                                  style={{
                                    color: "var(--primary)",
                                    fontFamily: "var(--font-display-active)",
                                  }}
                                  className="text-xs font-semibold shrink-0"
                                >
                                  {formatCurrency(
                                    Number(svc.price),
                                    settings.currency_code,
                                    settings.currency_locale
                                  )}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    }

                    if (sec.type === "addons" && addonSampleServices.length > 0) {
                      return (
                        <div key={sec.id} className="px-4 py-3 space-y-2">
                          <p
                            style={{ fontFamily: "var(--font-display-active)" }}
                            className="text-sm font-medium"
                          >
                            {sec.title}
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {addonSampleServices.map((a) => (
                              <span
                                key={a.id}
                                style={{
                                  borderColor: "var(--border)",
                                  backgroundColor: "var(--surface)",
                                }}
                                className="rounded-full border px-2.5 py-1 text-[10px]"
                              >
                                {a.name}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    }

                    if (sec.type === "testimonials" && draft.content.testimonials.length > 0) {
                      const first = draft.content.testimonials[0];
                      return (
                        <div key={sec.id} className="px-4 py-3 space-y-2">
                          <p
                            style={{ fontFamily: "var(--font-display-active)" }}
                            className="text-sm font-medium"
                          >
                            {sec.title}
                          </p>
                          <div
                            style={{
                              borderColor: "var(--border)",
                              backgroundColor: "var(--surface)",
                              borderRadius: "var(--ui-card-radius)",
                            }}
                            className="border p-3 space-y-1"
                          >
                            <div
                              style={{ color: "var(--accent)" }}
                              className="flex gap-0.5"
                            >
                              <Star className="h-2.5 w-2.5 fill-current" />
                              <Star className="h-2.5 w-2.5 fill-current" />
                              <Star className="h-2.5 w-2.5 fill-current" />
                              <Star className="h-2.5 w-2.5 fill-current" />
                              <Star className="h-2.5 w-2.5 fill-current" />
                            </div>
                            <p className="text-[10px] leading-snug">
                              &ldquo;{first.quote}&rdquo;
                            </p>
                            <p
                              style={{ color: "var(--muted-fg)" }}
                              className="text-[10px] font-semibold"
                            >
                              — {first.author}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    if (sec.type === "hours") {
                      return (
                        <div key={sec.id} className="px-4 py-3">
                          <div
                            style={{
                              borderColor: "var(--border)",
                              backgroundColor: "var(--surface)",
                              borderRadius: "var(--ui-card-radius)",
                            }}
                            className="border p-3 text-[10px] space-y-1"
                          >
                            <p className="font-semibold flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {sec.title}
                            </p>
                            <p style={{ color: "var(--muted-fg)" }}>
                              {formatWorkingDaysSummary(settings.working_days)} ·{" "}
                              {formatTime12h(settings.work_start_time)} –{" "}
                              {formatTime12h(settings.work_end_time)}
                            </p>
                          </div>
                        </div>
                      );
                    }

                    if (sec.type === "footer") {
                      return (
                        <div
                          key={sec.id}
                          style={{
                            backgroundColor: "var(--footer-bg)",
                            color: "var(--footer-text)",
                          }}
                          className="mt-3 px-4 py-4 text-center text-[10px]"
                        >
                          <p className="font-semibold uppercase tracking-widest">
                            {draft.brand.name}
                          </p>
                          <p className="mt-1 opacity-80">
                            {sec.subtitle || "Política de privacidad"}
                          </p>
                        </div>
                      );
                    }

                    return null;
                  })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Explicit Confirmation Modal */}
      {confirmModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setConfirmModal(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl border border-border bg-surface p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-accent/15 text-accent">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <h3 className="font-display text-xl font-semibold text-fg">
                  {confirmModal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="rounded-full p-1.5 text-muted-fg hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-sm leading-relaxed text-muted-fg">
              {confirmModal.description}
            </p>
            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="rounded-xl border border-border px-4 py-2.5 text-xs font-semibold text-fg hover:bg-surface-muted cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = confirmModal.onConfirm;
                  setConfirmModal(null);
                  fn();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent px-5 py-2.5 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                {confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
