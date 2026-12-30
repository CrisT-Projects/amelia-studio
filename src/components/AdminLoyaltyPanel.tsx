"use client";

import { useMemo, useState, useTransition } from "react";
import {
  Award,
  Cake,
  Check,
  Gift,
  Loader2,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { formatCurrency } from "@/lib/themes";
import {
  resolveLoyaltyConfig,
  type BirthdayLoyaltyTier,
  type LoyaltyConfig,
  type StampRewardType,
} from "@/lib/loyalty";
import { updateLoyaltyConfigAction } from "@/app/admin/actions";
import {
  CollapsibleSection,
  ExpandCollapseAllButton,
} from "@/components/CollapsibleSection";
import type { DiscountType, Service, SiteSettings } from "@/lib/types";

interface AdminLoyaltyPanelProps {
  settings: SiteSettings;
  services: Service[];
  onSettingsUpdated: (next: SiteSettings) => void;
  onNotify: (type: "success" | "error", message: string) => void;
}

export function AdminLoyaltyPanel({
  settings,
  services,
  onSettingsUpdated,
  onNotify,
}: AdminLoyaltyPanelProps) {
  const initialConfig = useMemo(
    () => resolveLoyaltyConfig(settings.loyalty_config),
    [settings.loyalty_config]
  );

  const [draft, setDraft] = useState<LoyaltyConfig>(initialConfig);
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() =>
    JSON.stringify(initialConfig)
  );
  const [isPending, startTransition] = useTransition();
  const [openBirthday, setOpenBirthday] = useState(false);
  const [openStamps, setOpenStamps] = useState(false);

  const allExpanded = openBirthday && openStamps;
  function handleToggleAll() {
    const next = !allExpanded;
    setOpenBirthday(next);
    setOpenStamps(next);
  }

  const isDirty = useMemo(
    () => JSON.stringify(draft) !== savedSnapshot,
    [draft, savedSnapshot]
  );

  const activeServices = useMemo(
    () => services.filter((s) => s.is_active),
    [services]
  );

  function addTier() {
    if (draft.birthdayTiers.length >= 6) return;
    const maxMin = draft.birthdayTiers.reduce(
      (m, t) => Math.max(m, t.minCompleted),
      0
    );
    const nextTier: BirthdayLoyaltyTier = {
      id: `tier-${Date.now()}`,
      name: `Nivel ${draft.birthdayTiers.length + 1}`,
      minCompleted: maxMin + 3,
      discountType: "percentage",
      discountValue: 20,
      description: "Nivel personalizado para clientas frecuentes.",
    };
    setDraft((prev) => ({
      ...prev,
      birthdayTiers: [...prev.birthdayTiers, nextTier],
    }));
  }

  function updateTier(id: string, patch: Partial<BirthdayLoyaltyTier>) {
    setDraft((prev) => ({
      ...prev,
      birthdayTiers: prev.birthdayTiers.map((t) =>
        t.id === id ? { ...t, ...patch } : t
      ),
    }));
  }

  function removeTier(id: string) {
    if (draft.birthdayTiers.length <= 1) {
      onNotify("error", "Debe existir al menos un nivel de cumpleaños.");
      return;
    }
    setDraft((prev) => ({
      ...prev,
      birthdayTiers: prev.birthdayTiers.filter((t) => t.id !== id),
    }));
  }

  function handleSave() {
    startTransition(async () => {
      const res = await updateLoyaltyConfigAction(draft);
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      const next = resolveLoyaltyConfig(res.settings.loyalty_config);
      setDraft(next);
      setSavedSnapshot(JSON.stringify(next));
      onSettingsUpdated(res.settings);
      onNotify(
        "success",
        "¡Reglas de Club Fidelidad, sellos y cumpleaños guardadas!"
      );
    });
  }

  return (
    <div className="space-y-4 min-w-0 max-w-full">
      {/* Header */}
      <div className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-border bg-surface p-4 sm:p-6 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5 min-w-0 sm:flex-1">
            <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-accent leading-snug">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              Solo editable por la administradora
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold text-fg leading-tight">
              Club AMELIA · Cumpleaños y Tarjeta de Sellos
            </h2>
            <p className="text-xs sm:text-sm text-muted-fg max-w-2xl leading-relaxed">
              Por defecto ambos programas inician desactivados para que puedas
              personalizar porcentajes, rangos de tiempo y premios antes de
              publicarlos a tus clientas.
            </p>
          </div>
          <div className="shrink-0 self-start">
            <ExpandCollapseAllButton
              allExpanded={allExpanded}
              onToggle={handleToggleAll}
            />
          </div>
        </div>
      </div>

      {/* SECTION 1: TIERED BIRTHDAY DISCOUNTS */}
      <CollapsibleSection
        title="1. Descuento de Cumpleaños por Nivel"
        subtitle="Premia con mayor descuento a las clientas recurrentes según sus citas completadas."
        icon={<Cake className="h-5 w-5" />}
        badge={
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
              draft.birthdayEnabled
                ? "bg-emerald-50 border border-emerald-300 text-emerald-900"
                : "bg-surface-muted border border-border text-muted-fg"
            }`}
          >
            {draft.birthdayEnabled ? "Activo" : "Desactivado"}
          </span>
        }
        headerRight={
          <label className="inline-flex items-center gap-1.5 rounded-full border border-border bg-bg/60 px-3 py-1.5 text-[11px] font-semibold text-fg cursor-pointer">
            <input
              type="checkbox"
              checked={draft.birthdayEnabled}
              onChange={(e) =>
                setDraft((p) => ({ ...p, birthdayEnabled: e.target.checked }))
              }
              className="accent-accent"
            />
            <span className="hidden sm:inline">
              {draft.birthdayEnabled ? "Activo" : "Activar"}
            </span>
          </label>
        }
        open={openBirthday}
        onToggle={() => setOpenBirthday((v) => !v)}
        bodyClassName="space-y-4"
      >

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-muted-fg">
              Ventana de evaluación (últimos meses)
            </span>
            <input
              type="number"
              min={1}
              max={36}
              value={draft.birthdayWindowMonths}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  birthdayWindowMonths: Math.max(
                    1,
                    Math.min(36, Number(e.target.value) || 6)
                  ),
                }))
              }
              className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
            />
            <p className="text-[11px] text-muted-fg">
              Se cuentan las citas completadas en los últimos{" "}
              <strong>{draft.birthdayWindowMonths} meses</strong>.
            </p>
          </label>
        </div>

        {/* Editable Tiers */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-fg">
              Niveles de descuento ({draft.birthdayTiers.length})
            </p>
            <button
              type="button"
              disabled={draft.birthdayTiers.length >= 6}
              onClick={addTier}
              className="inline-flex items-center gap-1 rounded-xl border border-border bg-bg/60 px-3 py-1.5 text-xs font-semibold text-fg hover:border-accent disabled:opacity-40 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-accent" />
              Agregar nivel
            </button>
          </div>

          <div className="space-y-2.5">
            {draft.birthdayTiers.map((tier) => (
              <div
                key={tier.id}
                className="grid gap-2.5 rounded-2xl border border-border bg-bg/40 p-3.5 sm:grid-cols-12 items-end"
              >
                <label className="sm:col-span-3 space-y-1 text-[11px]">
                  <span className="font-medium text-muted-fg">Nombre nivel</span>
                  <input
                    type="text"
                    value={tier.name}
                    onChange={(e) =>
                      updateTier(tier.id, { name: e.target.value })
                    }
                    className="w-full rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-fg"
                  />
                </label>

                <label className="sm:col-span-2 space-y-1 text-[11px]">
                  <span className="font-medium text-muted-fg">
                    Mín. citas comp.
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={200}
                    value={tier.minCompleted}
                    onChange={(e) =>
                      updateTier(tier.id, {
                        minCompleted: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-fg"
                  />
                </label>

                <label className="sm:col-span-3 space-y-1 text-[11px]">
                  <span className="font-medium text-muted-fg">Tipo descuento</span>
                  <select
                    value={tier.discountType}
                    onChange={(e) =>
                      updateTier(tier.id, {
                        discountType: e.target.value as DiscountType,
                      })
                    }
                    className="w-full rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-fg"
                  >
                    <option value="percentage">Porcentaje (%)</option>
                    <option value="fixed">
                      Monto fijo ({settings.currency_code})
                    </option>
                  </select>
                </label>

                <label className="sm:col-span-3 space-y-1 text-[11px]">
                  <span className="font-medium text-muted-fg">
                    Valor (0 = sin descuento)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={tier.discountType === "percentage" ? 100 : 10000000}
                    value={tier.discountValue}
                    onChange={(e) =>
                      updateTier(tier.id, {
                        discountValue: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="w-full rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs font-semibold text-fg"
                  />
                </label>

                <div className="sm:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() => removeTier(tier.id)}
                    title="Eliminar nivel"
                    className="rounded-xl border border-border bg-surface p-2 text-muted-fg hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <label className="sm:col-span-12 space-y-1 text-[11px]">
                  <span className="text-muted-fg">Descripción visible para la clienta</span>
                  <input
                    type="text"
                    value={tier.description}
                    onChange={(e) =>
                      updateTier(tier.id, { description: e.target.value })
                    }
                    className="w-full rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-fg"
                  />
                </label>
              </div>
            ))}
          </div>
        </div>
      </CollapsibleSection>

      {/* SECTION 2: DIGITAL STAMPS / BADGES CARD */}
      <CollapsibleSection
        title="2. Sistema de Insignias / Sellos por Servicio"
        subtitle="Cada cita completada suma 1 sello. Al completar la meta, la clienta desbloquea su premio."
        icon={<Award className="h-5 w-5" />}
        badge={
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
              draft.stampsEnabled
                ? "bg-emerald-50 border border-emerald-300 text-emerald-900"
                : "bg-surface-muted border border-border text-muted-fg"
            }`}
          >
            {draft.stampsEnabled ? "Activo" : "Desactivado"}
          </span>
        }
        headerRight={
          <label className="inline-flex items-center gap-1.5 rounded-full border border-border bg-bg/60 px-3 py-1.5 text-[11px] font-semibold text-fg cursor-pointer">
            <input
              type="checkbox"
              checked={draft.stampsEnabled}
              onChange={(e) =>
                setDraft((p) => ({ ...p, stampsEnabled: e.target.checked }))
              }
              className="accent-accent"
            />
            <span className="hidden sm:inline">
              {draft.stampsEnabled ? "Activo" : "Activar"}
            </span>
          </label>
        }
        open={openStamps}
        onToggle={() => setOpenStamps((v) => !v)}
        bodyClassName="space-y-4"
      >

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-muted-fg">
              Cantidad de sellos para el premio
            </span>
            <input
              type="number"
              min={2}
              max={30}
              value={draft.stampsRequired}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  stampsRequired: Math.max(
                    2,
                    Math.min(30, Number(e.target.value) || 6)
                  ),
                }))
              }
              className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-muted-fg">
              Rango de tiempo (días)
            </span>
            <input
              type="number"
              min={15}
              max={1095}
              value={draft.stampsWindowDays}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  stampsWindowDays: Math.max(
                    15,
                    Math.min(1095, Number(e.target.value) || 180)
                  ),
                }))
              }
              className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
            />
            <p className="text-[11px] text-muted-fg">
              Ej. 90 días (3 meses), 180 días (6 meses).
            </p>
          </label>

          <label className="space-y-1 text-xs">
            <span className="font-medium text-muted-fg">
              Vigencia informativa del premio (días)
            </span>
            <input
              type="number"
              min={1}
              max={365}
              value={draft.rewardValidityDays}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  rewardValidityDays: Math.max(
                    1,
                    Math.min(365, Number(e.target.value) || 30)
                  ),
                }))
              }
              className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="font-medium text-muted-fg">Tipo de premio</span>
            <select
              value={draft.rewardType}
              onChange={(e) =>
                setDraft((p) => ({
                  ...p,
                  rewardType: e.target.value as StampRewardType,
                }))
              }
              className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
            >
              <option value="free_service">Servicio gratis del catálogo</option>
              <option value="percentage">Porcentaje de descuento (%)</option>
              <option value="fixed">
                Descuento fijo ({settings.currency_code})
              </option>
            </select>
          </label>

          {draft.rewardType === "free_service" ? (
            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted-fg">
                Servicio gratis otorgado
              </span>
              <select
                value={draft.rewardServiceId ?? ""}
                onChange={(e) => {
                  const nextId = e.target.value || null;
                  const matched = activeServices.find((s) => s.id === nextId);
                  setDraft((p) => ({
                    ...p,
                    rewardServiceId: nextId,
                    rewardTitle: matched
                      ? `${matched.name} gratis`
                      : p.rewardTitle,
                  }));
                }}
                className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
              >
                <option value="">
                  — Elegir servicio del catálogo (ej. Pedicure) —
                </option>
                {activeServices.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} (
                    {formatCurrency(
                      Number(s.price),
                      settings.currency_code,
                      settings.currency_locale
                    )}
                    )
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted-fg">
                Valor del premio (
                {draft.rewardType === "percentage"
                  ? "%"
                  : settings.currency_code}
                )
              </span>
              <input
                type="number"
                min={1}
                max={draft.rewardType === "percentage" ? 100 : 10000000}
                value={draft.rewardDiscountValue}
                onChange={(e) =>
                  setDraft((p) => ({
                    ...p,
                    rewardDiscountValue: Math.max(
                      1,
                      Number(e.target.value) || 1
                    ),
                  }))
                }
                className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
              />
            </label>
          )}

          <label className="sm:col-span-2 space-y-1 text-xs">
            <span className="font-medium text-muted-fg">
              Nombre del premio visible para la clienta
            </span>
            <input
              type="text"
              value={draft.rewardTitle}
              onChange={(e) =>
                setDraft((p) => ({ ...p, rewardTitle: e.target.value }))
              }
              placeholder="Ej. Pedicure tradicional gratis"
              className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg"
            />
          </label>
        </div>

        {/* Mini Preview of Client Stamp Card */}
        <div className="rounded-2xl border border-accent/30 bg-bg/50 p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-fg">
              <Gift className="h-4 w-4 text-accent" />
              Vista previa tarjeta de sellos ({draft.stampsRequired} sellos en{" "}
              {draft.stampsWindowDays} días)
            </span>
            <span className="font-semibold text-accent">
              {draft.rewardTitle || "Premio especial"}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: Math.min(12, draft.stampsRequired) }).map(
              (_, i) => {
                const filled = i < Math.min(3, draft.stampsRequired - 1);
                const isLast = i === Math.min(12, draft.stampsRequired) - 1;
                return (
                  <div
                    key={i}
                    className={`flex h-9 w-9 items-center justify-center rounded-full border text-xs font-bold ${
                      filled
                        ? "border-accent bg-accent text-accent-fg"
                        : isLast
                        ? "border-dashed border-accent bg-accent/10 text-accent"
                        : "border-border bg-surface text-muted-fg"
                    }`}
                  >
                    {filled ? (
                      <Check className="h-4 w-4" />
                    ) : isLast ? (
                      <Gift className="h-4 w-4" />
                    ) : (
                      i + 1
                    )}
                  </div>
                );
              }
            )}
          </div>
        </div>
      </CollapsibleSection>

      {/* Dirty-State Save Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 shadow-xs">
        <p className="text-xs text-muted-fg">
          {isDirty ? (
            <span className="font-semibold text-accent">
              Tienes cambios pendientes por guardar en el Club de Fidelidad.
            </span>
          ) : (
            "Todas las reglas de fidelidad están sincronizadas."
          )}
        </p>
        <div className="flex items-center gap-2">
          {isDirty && (
            <>
              <button
                type="button"
                onClick={() => setDraft(JSON.parse(savedSnapshot))}
                className="rounded-xl border border-border px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
              >
                Descartar
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Guardar reglas de fidelidad
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
