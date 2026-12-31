"use client";

import { useMemo, useState, useTransition } from "react";
import {
  Cake,
  CalendarClock,
  Clock,
  Edit3,
  Gift,
  History,
  Loader2,
  Megaphone,
  Plus,
  Send,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { formatCurrency } from "@/lib/themes";
import { getLocalTodayISO } from "@/lib/availability";
import {
  cancelScheduledAnnouncementAction,
  deletePromotionAction,
  sendAnnouncementAction,
  sendScheduledAnnouncementNowAction,
  updateScheduledAnnouncementAction,
  upsertPromotionAction,
} from "@/app/admin/actions";
import {
  CollapsibleSection,
  ExpandCollapseAllButton,
} from "@/components/CollapsibleSection";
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
  onAnnouncementUpdated?: (item: Announcement) => void;
  onNotify: (type: "success" | "error", message: string) => void;
}

function formatScheduledDateTimeCO(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("es-CO", {
      timeZone: "America/Bogota",
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function parseScheduledToBogotaParts(iso: string | null | undefined): {
  date: string;
  time: string;
} {
  if (!iso) return { date: getLocalTodayISO(), time: "09:00" };
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return { date: getLocalTodayISO(), time: "09:00" };
  }
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Bogota",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const rawHour = get("hour");
  const hh = rawHour === "24" ? "00" : rawHour;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${hh}:${get("minute")}`,
  };
}

export function AdminPromotionsPanel({
  promotions,
  announcements,
  clientStats,
  loading,
  settings,
  onPromotionsChange,
  onAnnouncementCreated,
  onAnnouncementUpdated,
  onNotify,
}: AdminPromotionsPanelProps) {
  const [subTab, setSubTab] = useState<"promos" | "announcements">("promos");
  const [isPending, startTransition] = useTransition();
  const [busyAnnouncementId, setBusyAnnouncementId] = useState<string | null>(
    null
  );

  // Collapsible accordion state (clean compact view by default + "Desplegar todo")
  const [openPromoForm, setOpenPromoForm] = useState(false);
  const [openPromosList, setOpenPromosList] = useState(false);
  const [openAnnForm, setOpenAnnForm] = useState(false);
  const [openScheduledList, setOpenScheduledList] = useState(true);
  const [openAnnHistory, setOpenAnnHistory] = useState(false);

  const allExpanded =
    subTab === "promos"
      ? openPromoForm && openPromosList
      : openAnnForm && openScheduledList && openAnnHistory;

  function handleToggleAllSections() {
    const next = !allExpanded;
    if (subTab === "promos") {
      setOpenPromoForm(next);
      setOpenPromosList(next);
    } else {
      setOpenAnnForm(next);
      setOpenScheduledList(next);
      setOpenAnnHistory(next);
    }
  }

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
  const [annKind, setAnnKind] = useState<"promo" | "info" | "legal">("promo");
  const [annTitle, setAnnTitle] = useState("");
  const [annMessage, setAnnMessage] = useState("");
  const [annPromoId, setAnnPromoId] = useState("");
  const [annTarget, setAnnTarget] = useState<"all_clients" | "birthday_month">(
    "all_clients"
  );
  const [annSendMode, setAnnSendMode] = useState<"now" | "schedule">("now");
  const [annScheduleDate, setAnnScheduleDate] = useState(() =>
    getLocalTodayISO()
  );
  const [annScheduleTime, setAnnScheduleTime] = useState("09:00");

  // Edit Scheduled Announcement Modal State
  const [editingScheduled, setEditingScheduled] = useState<Announcement | null>(
    null
  );
  const [editKind, setEditKind] = useState<"promo" | "info" | "legal">("promo");
  const [editTitle, setEditTitle] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [editPromoId, setEditPromoId] = useState("");
  const [editTarget, setEditTarget] = useState<"all_clients" | "birthday_month">(
    "all_clients"
  );
  const [editDate, setEditDate] = useState("");
  const [editTime, setEditTime] = useState("09:00");
  const [savingScheduledEdit, setSavingScheduledEdit] = useState(false);

  const scheduledAnnouncements = useMemo(
    () =>
      announcements
        .filter((a) => a.status === "scheduled")
        .sort((a, b) =>
          (a.scheduled_for ?? "").localeCompare(b.scheduled_for ?? "")
        ),
    [announcements]
  );

  const pastAnnouncements = useMemo(
    () => announcements.filter((a) => a.status !== "scheduled"),
    [announcements]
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
    setOpenPromoForm(true);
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
    setOpenAnnForm(true);
  }

  function handleSendAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    const audienceLabel =
      annTarget === "birthday_month"
        ? `las ${clientStats.birthdayMonthClients} cumpleañera(s) de este mes`
        : `todas tus ${clientStats.totalClients} clienta(s) registradas`;

    let scheduledIso: string | null = null;
    if (annSendMode === "schedule") {
      if (!annScheduleDate || !annScheduleTime) {
        onNotify(
          "error",
          "Selecciona la fecha y hora para programar el envío."
        );
        return;
      }
      // Studio timezone is Colombia (America/Bogota, UTC-5 without DST)
      scheduledIso = `${annScheduleDate}T${annScheduleTime}:00-05:00`;
      if (new Date(scheduledIso).getTime() <= Date.now() + 60_000) {
        onNotify(
          "error",
          "La fecha y hora programada debe ser al menos 2 minutos en el futuro."
        );
        return;
      }
      if (
        !window.confirm(
          `¿Programar este aviso para el ${formatScheduledDateTimeCO(
            scheduledIso
          )} dirigido a ${audienceLabel}?`
        )
      ) {
        return;
      }
    } else {
      if (
        !window.confirm(
          `¿Confirmas enviar este aviso ahora por correo y notificación push a ${audienceLabel}?`
        )
      ) {
        return;
      }
    }

    startTransition(async () => {
      const res = await sendAnnouncementAction({
        title: annTitle,
        message: annMessage,
        promoId: annKind === "promo" ? annPromoId || null : null,
        targetAudience: annTarget,
        announcementKind: annKind,
        scheduledFor: scheduledIso,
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
      setAnnSendMode("now");
      if (res.scheduled) {
        setOpenScheduledList(true);
        onNotify(
          "success",
          `Aviso programado para el ${formatScheduledDateTimeCO(
            res.announcement.scheduled_for
          )}.`
        );
      } else {
        onNotify(
          "success",
          `Aviso enviado a ${res.stats.sent} de ${res.stats.total} clienta(s).`
        );
      }
    });
  }

  function openEditScheduledModal(ann: Announcement) {
    const { date, time } = parseScheduledToBogotaParts(ann.scheduled_for);
    setEditingScheduled(ann);
    setEditKind(
      ann.announcement_kind === "legal"
        ? "legal"
        : ann.announcement_kind === "info"
        ? "info"
        : "promo"
    );
    setEditTitle(ann.title);
    setEditMessage(ann.message);
    setEditPromoId(ann.promo_id ?? "");
    setEditTarget(ann.target_audience);
    setEditDate(date);
    setEditTime(time);
  }

  function closeEditScheduledModal() {
    if (savingScheduledEdit) return;
    setEditingScheduled(null);
  }

  async function handleSaveScheduledEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingScheduled) return;
    if (!editDate || !editTime) {
      onNotify("error", "Selecciona la fecha y hora para el aviso programado.");
      return;
    }
    const scheduledIso = `${editDate}T${editTime}:00-05:00`;
    if (new Date(scheduledIso).getTime() <= Date.now() + 60_000) {
      onNotify(
        "error",
        "La fecha y hora programada debe ser al menos 2 minutos en el futuro."
      );
      return;
    }

    setSavingScheduledEdit(true);
    const res = await updateScheduledAnnouncementAction({
      id: editingScheduled.id,
      title: editTitle,
      message: editMessage,
      promoId: editKind === "promo" ? editPromoId || null : null,
      targetAudience: editTarget,
      announcementKind: editKind,
      scheduledFor: scheduledIso,
    });
    setSavingScheduledEdit(false);

    if (!res.ok) {
      onNotify("error", res.error);
      return;
    }

    onAnnouncementUpdated?.(res.announcement);
    setEditingScheduled(null);
    onNotify(
      "success",
      `Aviso programado actualizado para el ${formatScheduledDateTimeCO(
        res.announcement.scheduled_for
      )}.`
    );
  }

  async function handleCancelScheduled(ann: Announcement) {
    if (
      !window.confirm(
        `¿Cancelar el envío programado de "${ann.title}"? No se enviará a las clientas.`
      )
    ) {
      return;
    }
    setBusyAnnouncementId(ann.id);
    const res = await cancelScheduledAnnouncementAction(ann.id);
    setBusyAnnouncementId(null);
    if (!res.ok) {
      onNotify("error", res.error);
      return;
    }
    onAnnouncementUpdated?.(res.announcement);
    onNotify("success", `Envío programado "${ann.title}" cancelado.`);
  }

  async function handleSendScheduledNow(ann: Announcement) {
    if (
      !window.confirm(
        `¿Enviar ahora mismo el aviso programado "${ann.title}" a sus destinatarias?`
      )
    ) {
      return;
    }
    setBusyAnnouncementId(ann.id);
    const res = await sendScheduledAnnouncementNowAction(ann.id);
    setBusyAnnouncementId(null);
    if (!res.ok) {
      onNotify("error", res.error);
      return;
    }
    onAnnouncementUpdated?.(res.announcement);
    onNotify(
      "success",
      `Aviso enviado ahora a ${res.stats.sent} de ${res.stats.total} clienta(s).`
    );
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
    <section className="mt-6 space-y-5 sm:mt-8 min-w-0 max-w-full">
      {/* Sub-navigation: Bonos y Promociones vs Avisos a Clientas */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
            {scheduledAnnouncements.length > 0 && (
              <span className="ml-0.5 rounded-full bg-amber-400/90 px-1.5 py-0.2 text-[10px] font-bold text-amber-950">
                {scheduledAnnouncements.length}
              </span>
            )}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-fg">
          <ExpandCollapseAllButton
            allExpanded={allExpanded}
            onToggle={handleToggleAllSections}
          />
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1.5">
            <Users className="h-3.5 w-3.5 text-accent" />
            {clientStats.totalClients} clienta(s)
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1.5 font-medium text-accent">
            <Cake className="h-3.5 w-3.5" />
            {clientStats.birthdayMonthClients} cumpleañera(s)
          </span>
        </div>
      </div>

      {subTab === "promos" ? (
        <div className="space-y-4 min-w-0">
          {/* Collapsible Create / Edit Promo Form */}
          <CollapsibleSection
            title={editingPromoId ? "Editar bono" : "Crear bono o promoción"}
            subtitle="Configura códigos de descuento porcentuales, fijos o de cumpleaños."
            icon={<Plus className="h-4 w-4" />}
            open={openPromoForm}
            onToggle={() => setOpenPromoForm((v) => !v)}
          >
            <form onSubmit={handleSavePromo} className="space-y-4 min-w-0">
              {editingPromoId && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-xs">
                  <span className="font-semibold text-accent">
                    Editando código: {code}
                  </span>
                  <button
                    type="button"
                    onClick={resetPromoForm}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-fg hover:text-fg cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                    Cancelar edición
                  </button>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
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
                      setCode(
                        e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "")
                      )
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
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-fg">
                    Tipo
                  </label>
                  <select
                    value={discountType}
                    onChange={(e) =>
                      setDiscountType(e.target.value as DiscountType)
                    }
                    className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  >
                    <option value="percentage">Porcentaje (%)</option>
                    <option value="fixed">
                      Valor fijo ({settings.currency_code})
                    </option>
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
                    placeholder={
                      discountType === "percentage" ? "15" : "10000"
                    }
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

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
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
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-muted-fg">
                    Límite de usos (vacío = ilimitado)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={maxUses}
                    onChange={(e) =>
                      setMaxUses(e.target.value.replace(/[^\d]/g, ""))
                    }
                    placeholder="Ej. 50"
                    className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs text-fg focus:border-accent focus:outline-none"
                  />
                </div>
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
          </CollapsibleSection>

          {/* Collapsible Configured Promotions List */}
          <CollapsibleSection
            title={`Bonos y promociones configuradas (${promotions.length})`}
            subtitle={`${activePromotions.length} activo(s) disponibles para redimir`}
            icon={<Tag className="h-4 w-4" />}
            open={openPromosList}
            onToggle={() => setOpenPromosList((v) => !v)}
          >
            {promotions.length === 0 ? (
              <p className="text-sm text-muted-fg">
                Aún no tienes bonos creados. Despliega “Crear bono o promoción”
                para agregar el primero.
              </p>
            ) : (
              <div className="space-y-3 min-w-0">
                {promotions.map((p) => (
                  <div
                    key={p.id}
                    className={`min-w-0 rounded-2xl border border-border bg-bg/35 p-4 space-y-2.5 ${
                      !p.is_active ? "opacity-60" : ""
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1 space-y-1">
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
                          title="Enviar o programar aviso con este bono"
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
          </CollapsibleSection>
        </div>
      ) : (
        <div className="space-y-4 min-w-0">
          {/* Collapsible Compose & Broadcast / Schedule Announcement */}
          <CollapsibleSection
            title="Crear, enviar o programar aviso"
            subtitle="Envía promociones o avisos informativos al instante o programa fecha y hora."
            icon={<Megaphone className="h-4 w-4" />}
            open={openAnnForm}
            onToggle={() => setOpenAnnForm((v) => !v)}
          >
            <form
              onSubmit={handleSendAnnouncement}
              className="space-y-4 min-w-0"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-muted-fg">
                  Se envía por correo electrónico y notificación push a las
                  clientas elegidas.
                </p>
                <button
                  type="button"
                  onClick={loadPrivacyPolicyTemplate}
                  className="inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-accent/10 px-3 py-1.5 text-[11px] font-semibold text-accent hover:bg-accent hover:text-accent-fg transition cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  Plantilla: Política de Privacidad
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted-fg">
                    Tipo de aviso
                  </label>
                  <div className="grid grid-cols-3 rounded-xl border border-accent/25 bg-surface-muted p-1 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setAnnKind("promo")}
                      className={`rounded-lg py-2 transition cursor-pointer ${
                        annKind === "promo"
                          ? "bg-primary text-primary-fg shadow-xs"
                          : "text-muted-fg hover:text-fg"
                      }`}
                    >
                      Promoción
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAnnKind("info");
                        setAnnPromoId("");
                      }}
                      className={`rounded-lg py-2 transition cursor-pointer ${
                        annKind === "info"
                          ? "bg-primary text-primary-fg shadow-xs"
                          : "text-muted-fg hover:text-fg"
                      }`}
                    >
                      Informativo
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
                      Privacidad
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
                      Cumple ({clientStats.birthdayMonthClients})
                    </button>
                  </div>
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

              {/* Send Now vs Schedule Future Date/Time */}
              <div className="rounded-2xl border border-border bg-bg/40 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-fg">
                    <CalendarClock className="h-4 w-4 text-accent" />
                    Momento del envío
                  </span>
                  <div className="grid grid-cols-2 rounded-xl border border-accent/25 bg-surface p-0.5 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setAnnSendMode("now")}
                      className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                        annSendMode === "now"
                          ? "bg-primary text-primary-fg shadow-2xs"
                          : "text-muted-fg hover:text-fg"
                      }`}
                    >
                      Enviar ahora
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnnSendMode("schedule")}
                      className={`rounded-lg px-3 py-1.5 transition cursor-pointer ${
                        annSendMode === "schedule"
                          ? "bg-accent text-accent-fg shadow-2xs"
                          : "text-muted-fg hover:text-fg"
                      }`}
                    >
                      Programar
                    </button>
                  </div>
                </div>

                {annSendMode === "schedule" && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-1">
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-muted-fg">
                        Fecha de envío
                      </span>
                      <input
                        type="date"
                        required
                        min={getLocalTodayISO()}
                        value={annScheduleDate}
                        onChange={(e) => setAnnScheduleDate(e.target.value)}
                        className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-medium text-muted-fg">
                        Hora (hora Colombia)
                      </span>
                      <input
                        type="time"
                        required
                        value={annScheduleTime}
                        onChange={(e) => setAnnScheduleTime(e.target.value)}
                        className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                      />
                    </label>
                    <p className="sm:col-span-2 text-[11px] text-muted-fg">
                      El sistema revisa y despacha avisos programados
                      automáticamente cada 30 minutos (también puedes enviarlo o
                      cancelarlo manualmente antes).
                    </p>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={isPending}
                className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer ${
                  annSendMode === "schedule"
                    ? "bg-accent text-accent-fg"
                    : "bg-primary text-primary-fg"
                }`}
              >
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : annSendMode === "schedule" ? (
                  <CalendarClock className="h-4 w-4" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {annSendMode === "schedule"
                  ? "Programar envío del aviso"
                  : "Enviar aviso ahora"}
              </button>
            </form>
          </CollapsibleSection>

          {/* Collapsible Scheduled Announcements Queue */}
          <CollapsibleSection
            title={`Avisos programados (${scheduledAnnouncements.length})`}
            subtitle={
              scheduledAnnouncements.length > 0
                ? "Se enviarán automáticamente en la fecha y hora elegidas."
                : "No tienes avisos programados pendientes."
            }
            icon={<CalendarClock className="h-4 w-4" />}
            badge={
              scheduledAnnouncements.length > 0 ? (
                <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-900">
                  Pendientes
                </span>
              ) : undefined
            }
            open={openScheduledList}
            onToggle={() => setOpenScheduledList((v) => !v)}
          >
            {scheduledAnnouncements.length === 0 ? (
              <p className="text-xs text-muted-fg">
                Cuando programes un aviso con fecha y hora futura aparecerá aquí
                para que puedas revisarlo, enviarlo antes o cancelarlo.
              </p>
            ) : (
              <div className="space-y-3 min-w-0">
                {scheduledAnnouncements.map((a) => (
                  <div
                    key={a.id}
                    className="min-w-0 max-w-full overflow-hidden rounded-2xl border border-amber-300/80 bg-amber-50/50 p-3.5 sm:p-4 space-y-3"
                  >
                    {/* Metadata badges row */}
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/80 bg-amber-100/90 px-2.5 py-1 text-[11px] font-semibold text-amber-950 whitespace-nowrap">
                        <Clock className="h-3 w-3 shrink-0 text-amber-800" />
                        {formatScheduledDateTimeCO(a.scheduled_for)}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-[11px] font-medium text-muted-fg border border-border whitespace-nowrap">
                        {a.target_audience === "birthday_month"
                          ? "🎂 Cumpleañeras"
                          : "👥 Todas"}
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2.5 py-1 text-[11px] font-medium text-accent border border-accent/30 whitespace-nowrap">
                        {a.announcement_kind === "legal"
                          ? "Privacidad"
                          : a.announcement_kind === "info"
                          ? "Informativo"
                          : "Promoción"}
                      </span>
                    </div>

                    {/* Title & Message */}
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-fg leading-snug break-words">
                        {a.title}
                      </p>
                      <p className="text-xs text-muted-fg leading-relaxed line-clamp-3 break-words">
                        {a.message}
                      </p>
                    </div>

                    {/* Action buttons bar */}
                    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-amber-200/80 pt-2.5">
                      <button
                        type="button"
                        disabled={busyAnnouncementId === a.id}
                        onClick={() => openEditScheduledModal(a)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-1.5 text-xs font-medium text-fg hover:border-accent hover:text-accent disabled:opacity-50 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Editar
                      </button>
                      <button
                        type="button"
                        disabled={busyAnnouncementId === a.id}
                        onClick={() => handleSendScheduledNow(a)}
                        className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-semibold text-accent-fg shadow-2xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {busyAnnouncementId === a.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        Enviar ahora
                      </button>
                      <button
                        type="button"
                        disabled={busyAnnouncementId === a.id}
                        onClick={() => handleCancelScheduled(a)}
                        className="inline-flex items-center gap-1.5 rounded-full border border-rose-300 bg-surface px-3.5 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-50 disabled:opacity-50 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancelar
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CollapsibleSection>

          {/* Collapsible Sent Announcements History */}
          <CollapsibleSection
            title={`Historial de avisos (${pastAnnouncements.length})`}
            subtitle="Registro de avisos enviados o cancelados."
            icon={<History className="h-4 w-4" />}
            open={openAnnHistory}
            onToggle={() => setOpenAnnHistory((v) => !v)}
          >
            {pastAnnouncements.length === 0 ? (
              <p className="text-sm text-muted-fg">
                Todavía no hay avisos enviados en el historial.
              </p>
            ) : (
              <div className="divide-y divide-border/70 min-w-0">
                {pastAnnouncements.map((a) => (
                  <div key={a.id} className="py-3 space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <p className="text-sm font-semibold text-fg break-words min-w-0">
                        {a.title}
                      </p>
                      {a.status === "cancelled" ? (
                        <span className="shrink-0 rounded-full border border-rose-300 bg-rose-50 px-2.5 py-0.5 text-[10px] font-semibold text-rose-800">
                          Cancelado
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full bg-accent/12 px-2.5 py-0.5 text-[10px] font-semibold text-accent">
                          {a.sent_count} enviada(s)
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-fg line-clamp-2 break-words">
                      {a.message}
                    </p>
                    <p className="text-[11px] text-muted-fg">
                      {a.target_audience === "birthday_month"
                        ? "🎂 Cumpleañeras del mes"
                        : "👥 Todas las clientas"}{" "}
                      ·{" "}
                      {new Date(
                        a.sent_at || a.created_at
                      ).toLocaleDateString("es-CO")}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CollapsibleSection>
        </div>
      )}

      {/* Edit Scheduled Announcement Modal Popup */}
      {editingScheduled && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
          onClick={closeEditScheduledModal}
        >
          <div
            className="w-full max-w-xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-accent/25 bg-surface p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                  Aviso programado
                </p>
                <h3 className="font-display text-2xl font-semibold text-fg">
                  Editar aviso programado
                </h3>
                <p className="mt-0.5 text-xs text-muted-fg">
                  Ajusta el tipo, mensaje, destinatarias o fecha/hora antes de su
                  envío.
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditScheduledModal}
                aria-label="Cerrar"
                className="rounded-full p-1.5 text-muted-fg hover:bg-surface-muted hover:text-fg cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveScheduledEdit} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-muted-fg">
                    Tipo de aviso
                  </label>
                  <div className="grid grid-cols-3 rounded-xl border border-accent/25 bg-surface-muted p-1 text-xs font-medium">
                    <button
                      type="button"
                      onClick={() => setEditKind("promo")}
                      className={`rounded-lg py-2 transition cursor-pointer ${
                        editKind === "promo"
                          ? "bg-primary text-primary-fg shadow-xs"
                          : "text-muted-fg hover:text-fg"
                      }`}
                    >
                      Promoción
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditKind("info");
                        setEditPromoId("");
                      }}
                      className={`rounded-lg py-2 transition cursor-pointer ${
                        editKind === "info"
                          ? "bg-primary text-primary-fg shadow-xs"
                          : "text-muted-fg hover:text-fg"
                      }`}
                    >
                      Informativo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditKind("legal");
                        setEditPromoId("");
                      }}
                      className={`rounded-lg py-2 transition cursor-pointer ${
                        editKind === "legal"
                          ? "bg-primary text-primary-fg shadow-xs"
                          : "text-muted-fg hover:text-fg"
                      }`}
                    >
                      Privacidad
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
                      onClick={() => setEditTarget("all_clients")}
                      className={`rounded-lg py-2 transition cursor-pointer ${
                        editTarget === "all_clients"
                          ? "bg-accent text-accent-fg shadow-xs"
                          : "text-muted-fg hover:text-fg"
                      }`}
                    >
                      Todas ({clientStats.totalClients})
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditTarget("birthday_month")}
                      className={`rounded-lg py-2 transition cursor-pointer ${
                        editTarget === "birthday_month"
                          ? "bg-accent text-accent-fg shadow-xs"
                          : "text-muted-fg hover:text-fg"
                      }`}
                    >
                      Cumple ({clientStats.birthdayMonthClients})
                    </button>
                  </div>
                </div>
              </div>

              {editKind === "promo" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-muted-fg">
                    Adjuntar bono / código activo (opcional)
                  </label>
                  <select
                    value={editPromoId}
                    onChange={(e) => setEditPromoId(e.target.value)}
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
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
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
                  value={editMessage}
                  onChange={(e) => setEditMessage(e.target.value)}
                  className="w-full rounded-xl border border-border bg-bg/50 p-3 text-sm text-fg focus:border-accent focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-2xl border border-border bg-bg/40 p-3.5">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-muted-fg">
                    Fecha de envío
                  </span>
                  <input
                    type="date"
                    required
                    min={getLocalTodayISO()}
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </label>
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-muted-fg">
                    Hora (hora Colombia)
                  </span>
                  <input
                    type="time"
                    required
                    value={editTime}
                    onChange={(e) => setEditTime(e.target.value)}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-border/70 pt-3">
                <button
                  type="button"
                  disabled={savingScheduledEdit}
                  onClick={closeEditScheduledModal}
                  className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingScheduledEdit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
                >
                  {savingScheduledEdit ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CalendarClock className="h-3.5 w-3.5" />
                  )}
                  Guardar cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
