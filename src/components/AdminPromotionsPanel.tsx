"use client";

import { useState, useTransition } from "react";
import {
  Cake,
  Edit3,
  Gift,
  Loader2,
  Megaphone,
  Plus,
  Send,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { formatCurrency } from "@/lib/themes";
import {
  deletePromotionAction,
  sendAnnouncementAction,
  upsertPromotionAction,
} from "@/app/admin/actions";
import type {
  Announcement,
  DiscountType,
  Promotion,
  SiteSettings,
} from "@/lib/types";

interface AdminPromotionsPanelProps {
  promotions: Promotion[];
  announcements: Announcement[];
  clientStats: { totalClients: number; birthdayMonthClients: number };
  loading: boolean;
  settings: SiteSettings;
  onPromotionsChange: (next: Promotion[]) => void;
  onAnnouncementCreated: (item: Announcement) => void;
  onNotify: (type: "success" | "error", message: string) => void;
}

export function AdminPromotionsPanel({
  promotions,
  announcements,
  clientStats,
  loading,
  settings,
  onPromotionsChange,
  onAnnouncementCreated,
  onNotify,
}: AdminPromotionsPanelProps) {
  const [subTab, setSubTab] = useState<"promos" | "announcements">("promos");
  const [isPending, startTransition] = useTransition();

  // Promo Form State (strings for numeric values so no stuck leading 0!)
  const [editingPromoId, setEditingPromoId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [discountType, setDiscountType] = useState<DiscountType>("percentage");
  const [discountValue, setDiscountValue] = useState("15");
  const [isBirthdayPromo, setIsBirthdayPromo] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [validFrom, setValidFrom] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [maxUses, setMaxUses] = useState("");

  // Announcement Form State
  const [annKind, setAnnKind] = useState<"promo" | "legal">("promo");
  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");
  const [annPromoId, setAnnPromoId] = useState("");
  const [annTarget, setAnnTarget] = useState<"all_clients" | "birthday_month">(
    "all_clients"
  );

  function loadPrivacyPolicyTemplate() {
    setAnnKind("legal");
    setAnnTarget("all_clients");
    setAnnPromoId("");
    setAnnTitle("Actualización de nuestra Política de Privacidad y Datos");
    setAnnMessage(
      `En ${settings.brand_name} actualizamos nuestra Política de Privacidad y Tratamiento de Datos Personales conforme a la Ley 1581 de 2012 (Habeas Data) para reflejar las nuevas mejoras de nuestra plataforma: fecha de cumpleaños opcional para bonos, notificaciones push voluntarias en tu celular, avisos de disponibilidad y medidas reforzadas de seguridad.\n\nPuedes consultar el documento completo en el botón de abajo y ejercer en cualquier momento tus derechos de consulta, actualización, supresión o revocatoria.`
    );
  }

  function resetPromoForm() {
    setEditingPromoId(null);
    setCode("");
    setTitle("");
    setDescription("");
    setDiscountType("percentage");
    setDiscountValue("15");
    setIsBirthdayPromo(false);
    setIsActive(true);
    setValidFrom("");
    setValidUntil("");
    setMaxUses("");
  }

  function startEditPromo(p: Promotion) {
    setEditingPromoId(p.id);
    setCode(p.code);
    setTitle(p.title);
    setDescription(p.description);
    setDiscountType(p.discount_type);
    setDiscountValue(String(Number(p.discount_value)));
    setIsBirthdayPromo(Boolean(p.is_birthday_promo));
    setIsActive(Boolean(p.is_active));
    setValidFrom(p.valid_from ?? "");
    setValidUntil(p.valid_until ?? "");
    setMaxUses(p.max_uses ? String(p.max_uses) : "");
  }

  function generateCode() {
    const prefix = isBirthdayPromo ? "CUMPLE" : "AMELIA";
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    setCode(`${prefix}${suffix}`);
  }

  const isPromoDirty = (() => {
    if (!editingPromoId) {
      return (
        code.trim().length > 0 &&
        title.trim().length > 0 &&
        discountValue.trim().length > 0
      );
    }
    const orig = promotions.find((p) => p.id === editingPromoId);
    if (!orig) return false;
    return (
      code !== orig.code ||
      title !== orig.title ||
      description !== orig.description ||
      discountType !== orig.discount_type ||
      discountValue !== String(Number(orig.discount_value)) ||
      isBirthdayPromo !== Boolean(orig.is_birthday_promo) ||
      isActive !== Boolean(orig.is_active) ||
      validFrom !== (orig.valid_from ?? "") ||
      validUntil !== (orig.valid_until ?? "") ||
      maxUses !== (orig.max_uses ? String(orig.max_uses) : "")
    );
  })();

  function handleSavePromo(e: React.FormEvent) {
    e.preventDefault();
    if (!isPromoDirty) return;

    const numericVal = Number(discountValue);
    if (!discountValue.trim() || !Number.isFinite(numericVal) || numericVal <= 0) {
      onNotify("error", "Ingresa un valor de descuento mayor a 0.");
      return;
    }

    const confirmed = window.confirm(
      editingPromoId
        ? `¿Confirmas que deseas guardar los cambios en el bono "${code.trim()}"?`
        : `¿Confirmas que deseas crear y guardar el bono "${code.trim()}"?`
    );
    if (!confirmed) return;

    startTransition(async () => {
      const res = await upsertPromotionAction({
        id: editingPromoId ?? undefined,
        code,
        title,
        description,
        discount_type: discountType,
        discount_value: numericVal,
        is_birthday_promo: isBirthdayPromo,
        is_active: isActive,
        valid_from: validFrom || null,
        valid_until: validUntil || null,
        max_uses: maxUses.trim() ? Number(maxUses) : null,
      });

      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }

      if (editingPromoId) {
        onPromotionsChange(
          promotions.map((p) => (p.id === res.promotion.id ? res.promotion : p))
        );
        onNotify("success", `Bono "${res.promotion.code}" actualizado.`);
      } else {
        onPromotionsChange([res.promotion, ...promotions]);
        onNotify("success", `Bono "${res.promotion.code}" creado correctamente.`);
      }
      resetPromoForm();
    });
  }

  function handleDeletePromo(p: Promotion) {
    if (!window.confirm(`¿Eliminar el bono "${p.code}" (${p.title})?`)) return;
    startTransition(async () => {
      const res = await deletePromotionAction(p.id);
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      onPromotionsChange(promotions.filter((item) => item.id !== p.id));
      if (editingPromoId === p.id) resetPromoForm();
      onNotify("success", `Bono "${p.code}" eliminado.`);
    });
  }

  function quickSendPromoAsAnnouncement(p: Promotion) {
    const discountTxt =
      p.discount_type === "percentage"
        ? `${Number(p.discount_value)}% de descuento`
        : `${formatCurrency(
            Number(p.discount_value),
            settings.currency_code,
            settings.currency_locale
          )} de descuento`;

    setAnnPromoId(p.id);
    setAnnTarget(p.is_birthday_promo ? "birthday_month" : "all_clients");
    setAnnTitle(
      p.is_birthday_promo
        ? `🎂 ¡Feliz mes de cumpleaños! Tu bono de ${discountTxt}`
        : `✨ ${p.title} — ${discountTxt}`
    );
    setAnnMessage(
      p.description?.trim()
        ? p.description.trim()
        : p.is_birthday_promo
        ? `Queremos celebrar tu cumpleaños en ${settings.brand_name}. Presenta o ingresa este código al agendar tu cita durante este mes.`
        : `Tenemos una promoción especial activa en ${settings.brand_name}. Usa este código al agendar tu próxima cita en línea.`
    );
    setSubTab("announcements");
  }

  function handleSendAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    const audienceLabel =
      annTarget === "birthday_month"
        ? `las ${clientStats.birthdayMonthClients} cumpleañera(s) de este mes`
        : `todas tus ${clientStats.totalClients} clienta(s) registradas`;
    if (
      !window.confirm(
        `¿Confirmas enviar este aviso por correo y notificación push a ${audienceLabel}?`
      )
    ) {
      return;
    }

    startTransition(async () => {
      const res = await sendAnnouncementAction({
        title: annTitle,
        message: annMessage,
        promoId: annKind === "legal" ? null : annPromoId || null,
        targetAudience: annTarget,
        announcementKind: annKind,
      });

      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }

      onAnnouncementCreated(res.announcement);
      setAnnTitle("");
      setAnnMessage("");
      setAnnPromoId("");
      setAnnKind("promo");
      onNotify(
        "success",
        `Aviso enviado a ${res.stats.sent} de ${res.stats.total} clienta(s).`
      );
    });
  }

  function formatDiscount(p: Promotion) {
    return p.discount_type === "percentage"
      ? `${Number(p.discount_value)}% OFF`
      : `-${formatCurrency(
          Number(p.discount_value),
          settings.currency_code,
          settings.currency_locale
        )}`;
  }

  const activePromotions = promotions.filter((p) => p.is_active);

  if (loading) {
    return (
      <div className="mt-8 flex items-center justify-center gap-2 rounded-3xl border border-border bg-surface py-16 text-sm text-muted-fg">
        <Loader2 className="h-4 w-4 animate-spin" />
        Cargando bonos y avisos...
      </div>
    );
  }

  return (
    <section className="mt-6 space-y-6 sm:mt-8">
      {/* Sub-navigation: Bonos y Promociones vs Avisos a Clientas */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex rounded-2xl border border-accent/25 bg-surface p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setSubTab("promos")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium transition cursor-pointer ${
              subTab === "promos"
                ? "bg-primary text-primary-fg shadow-xs"
                : "text-muted-fg hover:text-fg"
            }`}
          >
            <Gift className="h-3.5 w-3.5" />
            Bonos ({promotions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("announcements")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium transition cursor-pointer ${
              subTab === "announcements"
                ? "bg-primary text-primary-fg shadow-xs"
                : "text-muted-fg hover:text-fg"
            }`}
          >
            <Megaphone className="h-3.5 w-3.5" />
            Avisos ({announcements.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-fg">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1">
            <Users className="h-3.5 w-3.5 text-accent" />
            {clientStats.totalClients} clienta(s)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 font-medium text-accent">
            <Cake className="h-3.5 w-3.5" />
            {clientStats.birthdayMonthClients} cumpleañera(s) este mes
          </span>
        </div>
      </div>

      {subTab === "promos" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Create / Edit Promo Form */}
          <form
            onSubmit={handleSavePromo}
            className="rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-4 lg:col-span-5 self-start min-w-0"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-2xl font-semibold text-fg">
                  {editingPromoId ? "Editar bono" : "Crear bono o promoción"}
                </h2>
                <p className="text-xs text-muted-fg">
                  Configura códigos de descuento o el bono de cumpleaños.
                </p>
              </div>
              {editingPromoId && (
                <button
                  type="button"
                  onClick={resetPromoForm}
                  className="rounded-full p-1.5 text-muted-fg hover:bg-surface-muted cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-muted-fg">
                  Código del bono
                </label>
                <button
                  type="button"
                  onClick={generateCode}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  Generar
                </button>
              </div>
              <input
                type="text"
                required
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ""))
                }
                placeholder="Ej. CUMPLE15"
                className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2 text-sm font-semibold uppercase tracking-wider text-fg focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-fg">
                Nombre de la promoción
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej. Bono Mes de Cumpleaños"
                className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2 text-sm text-fg focus:border-accent focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-fg">
                  Tipo
                </label>
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                  className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                >
                  <option value="percentage">Porcentaje (%)</option>
                  <option value="fixed">Valor fijo ({settings.currency_code})</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-fg">
                  Descuento
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={discountValue}
                  onChange={(e) =>
                    setDiscountValue(
                      e.target.value
                        .replace(/,/g, ".")
                        .replace(/[^\d.]/g, "")
                        .replace(/(\..*)\./g, "$1")
                    )
                  }
                  placeholder={discountType === "percentage" ? "15" : "10000"}
                  className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-fg">
                Descripción (opcional)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej. Válido en todos los servicios de manicura"
                className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2 text-sm text-fg focus:border-accent focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-muted-fg">
                  Válido desde (opcional)
                </label>
                <input
                  type="date"
                  value={validFrom}
                  onChange={(e) => setValidFrom(e.target.value)}
                  className="w-full rounded-xl border border-border bg-bg/50 px-2.5 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-muted-fg">
                  Válido hasta (opcional)
                </label>
                <input
                  type="date"
                  min={validFrom || undefined}
                  value={validUntil}
                  onChange={(e) => setValidUntil(e.target.value)}
                  className="w-full rounded-xl border border-border bg-bg/50 px-2.5 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-muted-fg">
                Límite de usos (vacío = ilimitado)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={maxUses}
                onChange={(e) => setMaxUses(e.target.value.replace(/[^\d]/g, ""))}
                placeholder="Ej. 50"
                className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
              />
            </div>

            <div className="space-y-2 rounded-2xl border border-border/80 bg-bg/40 p-3 text-xs">
              <label className="flex items-start gap-2 text-fg cursor-pointer">
                <input
                  type="checkbox"
                  checked={isBirthdayPromo}
                  onChange={(e) => setIsBirthdayPromo(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border accent-accent"
                />
                <span>
                  <strong className="font-semibold">
                    Usar como bono de mes de cumpleaños
                  </strong>
                  <span className="block text-[11px] text-muted-fg">
                    Se entregará automáticamente a clientas en su mes de
                    cumpleaños.
                  </span>
                </span>
              </label>

              <label className="flex items-center gap-2 border-t border-border/60 pt-2 text-fg cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-border accent-accent"
                />
                <span>Bono activo para redimir</span>
              </label>
            </div>

            {isPromoDirty ? (
              <button
                type="submit"
                disabled={isPending}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-accent px-4 py-3 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plus className="h-4 w-4" />
                )}
                {editingPromoId ? "Guardar cambios del bono" : "Guardar bono"}
              </button>
            ) : (
              <p className="rounded-xl border border-dashed border-border py-2.5 text-center text-[11px] text-muted-fg">
                {editingPromoId
                  ? "Sin cambios pendientes en este bono"
                  : "Completa código, nombre y valor para guardar"}
              </p>
            )}
          </form>

          {/* Configured Promotions List */}
          <div className="rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-xs lg:col-span-7 min-w-0">
            <h3 className="font-display text-2xl font-semibold text-fg">
              Bonos y promociones configuradas ({promotions.length})
            </h3>
            {promotions.length === 0 ? (
              <p className="mt-4 text-sm text-muted-fg">
                Aún no tienes bonos creados. Crea el primero (por ejemplo, tu
                bono de cumpleaños) y envíalo a tus clientas.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {promotions.map((p) => (
                  <div
                    key={p.id}
                    className={`rounded-2xl border border-border bg-bg/35 p-4 space-y-2.5 ${
                      !p.is_active ? "opacity-60" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-lg border border-accent/40 bg-accent/12 px-2.5 py-0.5 text-xs font-bold tracking-wider text-accent">
                            <Tag className="h-3 w-3" />
                            {p.code}
                          </span>
                          <span className="rounded-full bg-emerald-50 border border-emerald-300 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900">
                            {formatDiscount(p)}
                          </span>
                          {p.is_birthday_promo && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                              <Cake className="h-3 w-3" />
                              Cumpleaños
                            </span>
                          )}
                          {!p.is_active && (
                            <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] text-muted-fg">
                              Inactivo
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-fg break-words">
                          {p.title}
                        </p>
                        {p.description && (
                          <p className="text-xs text-muted-fg break-words">
                            {p.description}
                          </p>
                        )}
                        <p className="text-[11px] text-muted-fg">
                          Usos: {p.uses_count}
                          {p.max_uses ? ` / ${p.max_uses}` : " (ilimitado)"}
                          {p.valid_until ? ` · Hasta ${p.valid_until}` : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => quickSendPromoAsAnnouncement(p)}
                          title="Enviar promoción por correo"
                          className="inline-flex items-center gap-1 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1.5 text-[11px] font-semibold text-accent hover:bg-accent hover:text-accent-fg transition cursor-pointer"
                        >
                          <Send className="h-3 w-3" />
                          Enviar
                        </button>
                        <button
                          type="button"
                          onClick={() => startEditPromo(p)}
                          title="Editar"
                          className="rounded-lg p-1.5 text-muted-fg hover:bg-accent/10 hover:text-accent cursor-pointer"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePromo(p)}
                          title="Eliminar"
                          className="rounded-lg p-1.5 text-muted-fg hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Compose & Broadcast Announcement */}
          <form
            onSubmit={handleSendAnnouncement}
            className="rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-xs space-y-4 lg:col-span-6 self-start min-w-0"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-display text-2xl font-semibold text-fg">
                  Enviar aviso a clientas
                </h2>
                <p className="text-xs text-muted-fg">
                  Envía promociones, bonos o avisos informativos (como
                  actualizaciones de privacidad) por correo y notificación push.
                </p>
              </div>
              <button
                type="button"
                onClick={loadPrivacyPolicyTemplate}
                className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-3 py-1.5 text-[11px] font-semibold text-accent hover:bg-accent hover:text-accent-fg transition cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                Plantilla: Política de Privacidad
              </button>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-fg">
                Tipo de aviso
              </label>
              <div className="grid grid-cols-2 rounded-xl border border-accent/25 bg-surface-muted p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setAnnKind("promo")}
                  className={`rounded-lg py-2 transition cursor-pointer ${
                    annKind === "promo"
                      ? "bg-primary text-primary-fg shadow-xs"
                      : "text-muted-fg hover:text-fg"
                  }`}
                >
                  Promoción / Bono
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAnnKind("legal");
                    setAnnPromoId("");
                  }}
                  className={`rounded-lg py-2 transition cursor-pointer ${
                    annKind === "legal"
                      ? "bg-primary text-primary-fg shadow-xs"
                      : "text-muted-fg hover:text-fg"
                  }`}
                >
                  Informativo / Privacidad
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-muted-fg">
                Destinatarias
              </label>
              <div className="grid grid-cols-2 rounded-xl border border-accent/25 bg-surface-muted p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setAnnTarget("all_clients")}
                  className={`rounded-lg py-2 transition cursor-pointer ${
                    annTarget === "all_clients"
                      ? "bg-accent text-accent-fg shadow-xs"
                      : "text-muted-fg hover:text-fg"
                  }`}
                >
                  Todas ({clientStats.totalClients})
                </button>
                <button
                  type="button"
                  onClick={() => setAnnTarget("birthday_month")}
                  className={`rounded-lg py-2 transition cursor-pointer ${
                    annTarget === "birthday_month"
                      ? "bg-accent text-accent-fg shadow-xs"
                      : "text-muted-fg hover:text-fg"
                  }`}
                >
                  Cumpleañeras ({clientStats.birthdayMonthClients})
                </button>
              </div>
            </div>

            {annKind === "promo" && (
              <div>
                <label className="mb-1 block text-xs font-medium text-muted-fg">
                  Adjuntar bono / código activo (opcional)
                </label>
                <select
                  value={annPromoId}
                  onChange={(e) => setAnnPromoId(e.target.value)}
                  className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                >
                  <option value="">Sin código adjunto (solo aviso)</option>
                  {activePromotions.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.title} ({formatDiscount(p)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-fg">
                Título / Asunto del aviso
              </label>
              <input
                type="text"
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Ej. ¡Promoción especial de esta semana!"
                className="w-full rounded-xl border border-border bg-bg/50 px-3.5 py-2.5 text-sm text-fg focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-muted-fg">
                Mensaje para tus clientas
              </label>
              <textarea
                rows={4}
                required
                value={annMessage}
                onChange={(e) => setAnnMessage(e.target.value)}
                placeholder="Cuéntales sobre tu promoción, descuento o novedad..."
                className="w-full rounded-xl border border-border bg-bg/50 p-3 text-sm text-fg focus:border-accent focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-3 text-xs font-semibold text-primary-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              Enviar aviso por correo
            </button>
          </form>

          {/* Sent Announcements History */}
          <div className="rounded-3xl border border-border bg-surface p-5 sm:p-6 shadow-xs lg:col-span-6 min-w-0">
            <h3 className="font-display text-2xl font-semibold text-fg">
              Historial de avisos enviados ({announcements.length})
            </h3>
            {announcements.length === 0 ? (
              <p className="mt-4 text-sm text-muted-fg">
                Todavía no has enviado avisos promocionales.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-border/70">
                {announcements.map((a) => (
                  <div key={a.id} className="py-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-fg break-words">
                        {a.title}
                      </p>
                      <span className="rounded-full bg-accent/12 px-2.5 py-0.5 text-[10px] font-semibold text-accent">
                        {a.sent_count} enviada(s)
                      </span>
                    </div>
                    <p className="text-xs text-muted-fg line-clamp-2 break-words">
                      {a.message}
                    </p>
                    <p className="text-[11px] text-muted-fg">
                      {a.target_audience === "birthday_month"
                        ? "🎂 Cumpleañeras del mes"
                        : "👥 Todas las clientas"}{" "}
                      · {new Date(a.created_at).toLocaleDateString("es-CO")}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
