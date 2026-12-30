"use client";

import { useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowUpCircle,
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  Droplets,
  Edit3,
  History,
  Loader2,
  Mail,
  Package,
  PackageOpen,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { addDaysToISO, getLocalTodayISO } from "@/lib/availability";
import { formatCurrency } from "@/lib/themes";
import {
  deleteInventoryItemAction,
  recordInventoryMovementAction,
  sendInventoryAlertsEmailAction,
  upsertInventoryItemAction,
} from "@/app/admin/actions";
import {
  CollapsibleSection,
  ExpandCollapseAllButton,
} from "@/components/CollapsibleSection";
import type {
  InventoryItem,
  InventoryMovement,
  InventoryTrackingMode,
  SiteSettings,
} from "@/lib/types";

interface AdminInventoryPanelProps {
  items: InventoryItem[];
  movements: InventoryMovement[];
  loading: boolean;
  settings: SiteSettings;
  onRefresh: () => void;
  onItemsChange: (next: InventoryItem[]) => void;
  onMovementAdded: (mov: InventoryMovement) => void;
  onNotify: (type: "success" | "error", message: string) => void;
}

const INVENTORY_CATEGORIES = [
  "Acrílico y Monómero",
  "Geles y Bases",
  "Esmaltes",
  "Desechables y Limas",
  "Higiene y Bioseguridad",
  "Decoración y Nail Art",
  "Herramientas",
  "General",
];

const INVENTORY_UNITS = [
  "unidades",
  "ml",
  "g",
  "oz",
  "frascos",
  "cajas",
  "paquetes",
  "litros",
];

const VOLUME_LEVEL_PRESETS = [
  { pct: 100, label: "100%", hint: "Lleno" },
  { pct: 75, label: "75%", hint: "¾" },
  { pct: 50, label: "50%", hint: "½" },
  { pct: 25, label: "25%", hint: "¼" },
  { pct: 10, label: "10%", hint: "Casi vacío" },
  { pct: 0, label: "0%", hint: "Vacío" },
];

function isItemLowStock(item: InventoryItem): boolean {
  if (!item.reminder_enabled) return false;
  if (Number(item.quantity) <= 0) return true;
  if (item.tracking_mode === "volume") {
    const byPercent =
      Number(item.sealed_containers) <= 0 &&
      Number(item.open_container_percent) <=
        Number(item.low_stock_percent_threshold);
    const byQty =
      Number(item.low_stock_threshold) > 0 &&
      Number(item.quantity) <= Number(item.low_stock_threshold);
    return byPercent || byQty;
  }
  return (
    Number(item.low_stock_threshold) > 0 &&
    Number(item.quantity) <= Number(item.low_stock_threshold)
  );
}

function getExpirationState(
  expDate: string | null,
  todayISO: string,
  soonISO: string
): "expired" | "soon" | "ok" | "none" {
  if (!expDate) return "none";
  if (expDate < todayISO) return "expired";
  if (expDate <= soonISO) return "soon";
  return "ok";
}

function formatQty(val: number): string {
  const num = Number(val) || 0;
  return Number.isInteger(num) ? String(num) : num.toFixed(1);
}

export function AdminInventoryPanel({
  items,
  movements,
  loading,
  settings,
  onRefresh,
  onItemsChange,
  onMovementAdded,
  onNotify,
}: AdminInventoryPanelProps) {
  const todayISO = getLocalTodayISO();
  const soonISO = addDaysToISO(todayISO, 30);

  // Collapsible sections for clean view + "Desplegar todo"
  const [openOverview, setOpenOverview] = useState(false);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [openList, setOpenList] = useState(true);
  const [openHistory, setOpenHistory] = useState(false);

  const allExpanded = openOverview && openList && openHistory;
  function handleToggleAll() {
    const next = !allExpanded;
    setOpenOverview(next);
    setOpenList(next);
    setOpenHistory(next);
  }

  // Filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "low_stock" | "expiring" | "volume"
  >("all");

  // Create / Edit Form State
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Acrílico y Monómero");
  const [photoUrl, setPhotoUrl] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [trackingMode, setTrackingMode] =
    useState<InventoryTrackingMode>("unit");
  const [unit, setUnit] = useState("unidades");
  const [quantity, setQuantity] = useState("1");
  const [containerCapacity, setContainerCapacity] = useState("240");
  const [sealedContainers, setSealedContainers] = useState("0");
  const [openContainerPercent, setOpenContainerPercent] = useState(100);
  const [unitCost, setUnitCost] = useState("");
  const [entryDate, setEntryDate] = useState(todayISO);
  const [exitDate, setExitDate] = useState("");
  const [expirationDate, setExpirationDate] = useState("");
  const [lowStockThreshold, setLowStockThreshold] = useState("2");
  const [lowStockPercentThreshold, setLowStockPercentThreshold] = useState(50);
  const [reminderEnabled, setReminderEnabled] = useState(true);
  const [notes, setNotes] = useState("");

  // Quick Entry / Exit inline drawer per item
  const [activeMovementCard, setActiveMovementCard] = useState<{
    itemId: string;
    type: "entry" | "exit";
  } | null>(null);
  const [movAmount, setMovAmount] = useState("1");
  const [movContainers, setMovContainers] = useState("1");
  const [movUseContainers, setMovUseContainers] = useState(true);
  const [movDate, setMovDate] = useState(todayISO);
  const [movCost, setMovCost] = useState("");
  const [movNotes, setMovNotes] = useState("");

  // Delete confirmation modal
  const [deletingItem, setDeletingItem] = useState<InventoryItem | null>(null);

  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [sendingAlertEmail, setSendingAlertEmail] = useState(false);
  const [isPending, startTransition] = useTransition();

  function resetForm() {
    setEditingItemId(null);
    setName("");
    setCategory("Acrílico y Monómero");
    setPhotoUrl("");
    setTrackingMode("unit");
    setUnit("unidades");
    setQuantity("1");
    setContainerCapacity("240");
    setSealedContainers("0");
    setOpenContainerPercent(100);
    setUnitCost("");
    setEntryDate(todayISO);
    setExitDate("");
    setExpirationDate("");
    setLowStockThreshold("2");
    setLowStockPercentThreshold(50);
    setReminderEnabled(true);
    setNotes("");
  }

  function startNewItem() {
    resetForm();
    setFormModalOpen(true);
  }

  function startEditItem(item: InventoryItem) {
    setEditingItemId(item.id);
    setName(item.name);
    setCategory(item.category || "General");
    setPhotoUrl(item.photo_url || "");
    setTrackingMode(item.tracking_mode);
    setUnit(item.unit || "unidades");
    setQuantity(String(Number(item.quantity)));
    setContainerCapacity(
      item.container_capacity ? String(Number(item.container_capacity)) : "240"
    );
    setSealedContainers(String(Number(item.sealed_containers) || 0));
    setOpenContainerPercent(Number(item.open_container_percent ?? 100));
    setUnitCost(Number(item.unit_cost) > 0 ? String(Number(item.unit_cost)) : "");
    setEntryDate(item.entry_date || "");
    setExitDate(item.exit_date || "");
    setExpirationDate(item.expiration_date || "");
    setLowStockThreshold(String(Number(item.low_stock_threshold) || 0));
    setLowStockPercentThreshold(Number(item.low_stock_percent_threshold ?? 50));
    setReminderEnabled(Boolean(item.reminder_enabled));
    setNotes(item.notes || "");
    setFormModalOpen(true);
  }

  function closeFormModal() {
    if (isPending || uploadingPhoto) return;
    resetForm();
    setFormModalOpen(false);
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onNotify("error", "La foto debe pesar menos de 5 MB.");
      return;
    }
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (!allowed.includes(file.type)) {
      onNotify("error", "Usa una imagen PNG, JPG o WebP.");
      return;
    }
    setUploadingPhoto(true);
    try {
      const supabase = createClient();
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const filePath = `inventory/item-${Date.now()}.${ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("brand-assets")
        .upload(filePath, file, { upsert: true });

      if (uploadErr) {
        onNotify("error", `Error subiendo foto: ${uploadErr.message}`);
        return;
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from("brand-assets").getPublicUrl(filePath);
      setPhotoUrl(publicUrl);
      onNotify("success", "Foto del producto cargada correctamente.");
    } catch {
      onNotify("error", "No se pudo subir la foto del producto.");
    } finally {
      setUploadingPhoto(false);
    }
  }

  function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await upsertInventoryItemAction({
        id: editingItemId ?? undefined,
        name,
        category,
        photo_url: photoUrl || null,
        tracking_mode: trackingMode,
        unit,
        quantity: Number(quantity) || 0,
        container_capacity:
          trackingMode === "volume" ? Number(containerCapacity) || 240 : null,
        sealed_containers:
          trackingMode === "volume" ? Number(sealedContainers) || 0 : 0,
        open_container_percent:
          trackingMode === "volume" ? openContainerPercent : 100,
        unit_cost: Number(unitCost) || 0,
        entry_date: entryDate || null,
        exit_date: exitDate || null,
        expiration_date: expirationDate || null,
        low_stock_threshold: Number(lowStockThreshold) || 0,
        low_stock_percent_threshold: lowStockPercentThreshold,
        reminder_enabled: reminderEnabled,
        notes,
      });

      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }

      if (editingItemId) {
        onItemsChange(
          items.map((i) => (i.id === res.item.id ? res.item : i))
        );
        onNotify("success", `Insumo "${res.item.name}" actualizado.`);
      } else {
        onItemsChange(
          [...items, res.item].sort((a, b) => a.name.localeCompare(b.name))
        );
        if (res.initialMovement) {
          onMovementAdded(res.initialMovement);
        }
        onNotify("success", `Insumo "${res.item.name}" agregado al inventario.`);
      }
      resetForm();
      setFormModalOpen(false);
    });
  }

  function openMovementBox(item: InventoryItem, type: "entry" | "exit") {
    setActiveMovementCard({ itemId: item.id, type });
    setMovDate(todayISO);
    setMovNotes("");
    setMovCost(
      type === "entry" && Number(item.unit_cost) > 0
        ? String(Number(item.unit_cost))
        : ""
    );
    if (item.tracking_mode === "volume" && type === "entry") {
      setMovUseContainers(true);
      setMovContainers("1");
      setMovAmount(String(Number(item.container_capacity) || 100));
    } else {
      setMovUseContainers(false);
      setMovAmount(item.tracking_mode === "volume" ? "30" : "1");
    }
  }

  function handleSubmitMovement(item: InventoryItem, e: React.FormEvent) {
    e.preventDefault();
    if (!activeMovementCard) return;
    setBusyItemId(item.id);

    startTransition(async () => {
      const res = await recordInventoryMovementAction({
        itemId: item.id,
        movementType: activeMovementCard.type,
        amount:
          activeMovementCard.type === "entry" &&
          item.tracking_mode === "volume" &&
          movUseContainers
            ? undefined
            : Number(movAmount) || 0,
        containersAdded:
          activeMovementCard.type === "entry" &&
          item.tracking_mode === "volume" &&
          movUseContainers
            ? Number(movContainers) || 1
            : undefined,
        movementDate: movDate,
        unitCost: movCost.trim() ? Number(movCost) : null,
        notes: movNotes,
      });

      setBusyItemId(null);
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }

      onItemsChange(items.map((i) => (i.id === res.item.id ? res.item : i)));
      onMovementAdded(res.movement);
      setActiveMovementCard(null);
      onNotify(
        "success",
        res.triggeredLowStock
          ? `Movimiento registrado. ⚠️ Alerta: "${res.item.name}" alcanzó el mínimo de stock.`
          : `${
              activeMovementCard.type === "entry" ? "Entrada" : "Salida"
            } registrada en "${res.item.name}".`
      );
    });
  }

  function handleQuickVolumeLevel(item: InventoryItem, pct: number) {
    setBusyItemId(item.id);
    startTransition(async () => {
      const res = await recordInventoryMovementAction({
        itemId: item.id,
        movementType: "level_update",
        newOpenPercent: pct,
        movementDate: todayISO,
      });
      setBusyItemId(null);
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      onItemsChange(items.map((i) => (i.id === res.item.id ? res.item : i)));
      onMovementAdded(res.movement);
      onNotify(
        "success",
        res.triggeredLowStock
          ? `Nivel de "${res.item.name}" actualizado a ${pct}%. ⚠️ ¡Hora de pedir reposición!`
          : `Nivel de "${res.item.name}" actualizado a ${pct}%.`
      );
    });
  }

  function handleOpenReserveContainer(item: InventoryItem) {
    setBusyItemId(item.id);
    startTransition(async () => {
      const res = await recordInventoryMovementAction({
        itemId: item.id,
        movementType: "level_update",
        openNextContainer: true,
        movementDate: todayISO,
      });
      setBusyItemId(null);
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      onItemsChange(items.map((i) => (i.id === res.item.id ? res.item : i)));
      onMovementAdded(res.movement);
      onNotify(
        "success",
        `Nuevo envase de "${res.item.name}" abierto (100% en uso · ${res.item.sealed_containers} cerrado(s) en reserva).`
      );
    });
  }

  function handleConfirmDelete() {
    if (!deletingItem) return;
    const target = deletingItem;
    startTransition(async () => {
      const res = await deleteInventoryItemAction(target.id);
      if (!res.ok) {
        onNotify("error", res.error);
        return;
      }
      onItemsChange(items.filter((i) => i.id !== target.id));
      if (editingItemId === target.id) resetForm();
      setDeletingItem(null);
      onNotify("success", `Insumo "${target.name}" eliminado.`);
    });
  }

  async function handleSendAlertEmail() {
    setSendingAlertEmail(true);
    const res = await sendInventoryAlertsEmailAction();
    setSendingAlertEmail(false);
    if (!res.ok) {
      onNotify("error", res.error);
      return;
    }
    onNotify(
      "success",
      `Resumen de inventario (${res.count} alerta(s)) enviado a tu correo.`
    );
  }

  const stats = useMemo(() => {
    let lowStockCount = 0;
    let expiringCount = 0;
    let totalValue = 0;
    for (const item of items) {
      if (isItemLowStock(item)) lowStockCount += 1;
      const expState = getExpirationState(
        item.expiration_date,
        todayISO,
        soonISO
      );
      if (expState === "expired" || expState === "soon") expiringCount += 1;
      if (item.tracking_mode === "volume" && item.container_capacity) {
        const approxContainers =
          Number(item.sealed_containers) +
          Number(item.open_container_percent) / 100;
        totalValue += approxContainers * Number(item.unit_cost || 0);
      } else {
        totalValue += Number(item.quantity || 0) * Number(item.unit_cost || 0);
      }
    }
    return {
      totalItems: items.length,
      lowStockCount,
      expiringCount,
      totalValue,
    };
  }, [items, todayISO, soonISO]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (q) {
        const hay = `${item.name} ${item.category} ${item.notes} ${item.unit}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (categoryFilter !== "all" && item.category !== categoryFilter) {
        return false;
      }
      if (statusFilter === "low_stock") return isItemLowStock(item);
      if (statusFilter === "expiring") {
        const st = getExpirationState(item.expiration_date, todayISO, soonISO);
        return st === "expired" || st === "soon";
      }
      if (statusFilter === "volume") return item.tracking_mode === "volume";
      return true;
    });
  }, [items, search, categoryFilter, statusFilter, todayISO, soonISO]);

  if (loading) {
    return (
      <div className="mt-8 flex items-center justify-center gap-2 rounded-3xl border border-border bg-surface py-16 text-sm text-muted-fg">
        <Loader2 className="h-4 w-4 animate-spin text-accent" />
        Cargando gestión de insumos...
      </div>
    );
  }

  return (
    <section className="mt-6 space-y-4 sm:mt-8 min-w-0 max-w-full">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 sm:flex-1">
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-fg">
            Gestión de Insumos
          </h2>
          <p className="mt-0.5 text-xs text-muted-fg">
            Controla entradas, salidas, fechas de vencimiento, recordatorios de
            stock y nivel visual de productos líquidos o por volumen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ExpandCollapseAllButton
            allExpanded={allExpanded}
            onToggle={handleToggleAll}
          />
          <button
            type="button"
            onClick={startNewItem}
            className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Nuevo insumo
          </button>
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-muted transition cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5 text-accent" />
            Actualizar
          </button>
        </div>
      </div>

      {/* Live Stock & Expiration Reminder Banner */}
      {(stats.lowStockCount > 0 || stats.expiringCount > 0) && (
        <div className="min-w-0 max-w-full overflow-hidden rounded-3xl border border-amber-300 bg-amber-50/80 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <Bell className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div className="min-w-0 text-xs text-amber-950 space-y-1">
              <p className="font-semibold">
                Recordatorio de inventario activo
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {stats.lowStockCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("low_stock");
                      setOpenList(true);
                    }}
                    className="rounded-full border border-amber-400 bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-950 hover:bg-amber-200 cursor-pointer"
                  >
                    ⚠️ {stats.lowStockCount} por agotarse / agotado(s)
                  </button>
                )}
                {stats.expiringCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setStatusFilter("expiring");
                      setOpenList(true);
                    }}
                    className="rounded-full border border-rose-300 bg-rose-100 px-2.5 py-0.5 text-[11px] font-semibold text-rose-900 hover:bg-rose-200 cursor-pointer"
                  >
                    ⏰ {stats.expiringCount} próximo(s) a vencer / vencido(s)
                  </button>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={sendingAlertEmail}
            onClick={handleSendAlertEmail}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-900 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {sendingAlertEmail ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Mail className="h-3.5 w-3.5" />
            )}
            Enviar lista a mi correo
          </button>
        </div>
      )}

      {/* Section 1: Overview KPIs & Filters */}
      <CollapsibleSection
        title="Resumen, búsqueda y filtros"
        subtitle={`${stats.totalItems} producto(s) · ${stats.lowStockCount} stock bajo · Valor est. ${formatCurrency(
          stats.totalValue,
          settings.currency_code,
          settings.currency_locale
        )}`}
        icon={<Search className="h-4 w-4" />}
        open={openOverview}
        onToggle={() => setOpenOverview((v) => !v)}
        bodyClassName="space-y-4"
      >
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className={`min-w-0 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
              statusFilter === "all"
                ? "border-accent bg-accent/10 ring-2 ring-accent/20"
                : "border-border bg-bg/40 hover:border-accent/45"
            }`}
          >
            <p className="text-[11px] font-medium text-muted-fg truncate">
              Total insumos
            </p>
            <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-fg">
              {stats.totalItems}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("low_stock")}
            className={`min-w-0 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
              statusFilter === "low_stock"
                ? "border-amber-500 bg-amber-50 ring-2 ring-amber-400/30"
                : "border-border bg-bg/40 hover:border-amber-400"
            }`}
          >
            <p className="text-[11px] font-medium text-amber-800 truncate">
              Stock bajo
            </p>
            <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-amber-700">
              {stats.lowStockCount}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setStatusFilter("expiring")}
            className={`min-w-0 rounded-2xl border p-3.5 text-left transition cursor-pointer ${
              statusFilter === "expiring"
                ? "border-rose-500 bg-rose-50 ring-2 ring-rose-400/30"
                : "border-border bg-bg/40 hover:border-rose-400"
            }`}
          >
            <p className="text-[11px] font-medium text-rose-800 truncate">
              Por vencer (30d)
            </p>
            <p className="mt-0.5 font-display text-2xl sm:text-3xl font-semibold text-rose-700">
              {stats.expiringCount}
            </p>
          </button>

          <div className="min-w-0 rounded-2xl border border-border bg-bg/40 p-3.5">
            <p className="text-[11px] font-medium text-muted-fg truncate">
              Valor estimado
            </p>
            <p className="mt-0.5 font-display text-xl sm:text-2xl font-semibold text-accent truncate">
              {formatCurrency(
                stats.totalValue,
                settings.currency_code,
                settings.currency_locale
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar producto, categoría o nota..."
              className="w-full rounded-xl border border-border bg-bg/50 py-2 pl-9 pr-3 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full sm:w-auto rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs font-medium text-fg focus:border-accent focus:outline-none"
            >
              <option value="all">Todas las categorías</option>
              {INVENTORY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(e.target.value as typeof statusFilter)
              }
              className="w-full sm:w-auto rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs font-medium text-fg focus:border-accent focus:outline-none"
            >
              <option value="all">Todos los estados</option>
              <option value="low_stock">Solo stock bajo</option>
              <option value="expiring">Próximos a vencer / vencidos</option>
              <option value="volume">Líquidos / volumen (%)</option>
            </select>
          </div>
        </div>
      </CollapsibleSection>

      {/* Create / Edit Product Modal Popup */}
      {formModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
          onClick={closeFormModal}
        >
          <div
            className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-accent/25 bg-surface p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-border/70 pb-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
                  Inventario de insumos
                </p>
                <h3 className="font-display text-2xl font-semibold text-fg">
                  {editingItemId ? "Editar insumo" : "Registrar nuevo insumo"}
                </h3>
                <p className="mt-0.5 text-xs text-muted-fg">
                  Foto, unidades, valor, fechas de entrada/salida/vencimiento y
                  recordatorio de stock.
                </p>
              </div>
              <button
                type="button"
                onClick={closeFormModal}
                aria-label="Cerrar"
                className="rounded-full p-1.5 text-muted-fg hover:bg-surface-muted hover:text-fg cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-4 min-w-0">
          {editingItemId && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-xs">
              <span className="font-semibold text-accent truncate">
                Editando: {name}
              </span>
              <button
                type="button"
                onClick={resetForm}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-fg hover:text-fg cursor-pointer shrink-0"
              >
                <X className="h-3.5 w-3.5" />
                Cancelar edición
              </button>
            </div>
          )}

          {/* Photo Upload + Name + Category */}
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
            <div className="flex items-center gap-3 shrink-0">
              <div className="h-20 w-20 overflow-hidden rounded-2xl border border-border bg-bg/50 flex items-center justify-center shrink-0">
                {photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoUrl}
                    alt={name || "Foto del producto"}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <Package className="h-8 w-8 text-muted-fg/50" />
                )}
              </div>
              <div className="space-y-1.5 sm:hidden">
                <label className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-primary-fg cursor-pointer">
                  {uploadingPhoto ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                  {photoUrl ? "Cambiar foto" : "Subir foto"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl("")}
                    className="block text-[11px] text-rose-700 hover:underline cursor-pointer"
                  >
                    Quitar foto
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 min-w-0 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs min-w-0">
                  <span className="font-medium text-muted-fg">
                    Nombre del producto *
                  </span>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Monómero Mia Secret 240 ml"
                    className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </label>

                <label className="space-y-1 text-xs min-w-0">
                  <span className="font-medium text-muted-fg">Categoría</span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  >
                    {INVENTORY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="hidden sm:flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-fg hover:opacity-90 cursor-pointer">
                  {uploadingPhoto ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                  {photoUrl ? "Cambiar foto" : "Subir foto del producto"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl("")}
                    className="rounded-xl border border-border px-2.5 py-1.5 text-xs text-rose-700 hover:bg-rose-50 cursor-pointer"
                  >
                    Quitar foto
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Tracking Mode Selector: Units vs Bulk Volume (%) */}
          <div className="rounded-2xl border border-border bg-bg/40 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-fg">
                ¿Cómo prefieres medir este producto?
              </span>
              <div className="grid grid-cols-2 w-full sm:w-auto rounded-xl border border-accent/25 bg-surface p-0.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => {
                    setTrackingMode("unit");
                    if (unit === "ml") setUnit("unidades");
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                    trackingMode === "unit"
                      ? "bg-primary text-primary-fg shadow-2xs"
                      : "text-muted-fg hover:text-fg"
                  }`}
                >
                  <Package className="h-3.5 w-3.5" />
                  Por cantidad
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTrackingMode("volume");
                    if (unit === "unidades") setUnit("ml");
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 transition cursor-pointer ${
                    trackingMode === "volume"
                      ? "bg-accent text-accent-fg shadow-2xs"
                      : "text-muted-fg hover:text-fg"
                  }`}
                >
                  <Droplets className="h-3.5 w-3.5" />
                  Volumen / Nivel (%)
                </button>
              </div>
            </div>

            {trackingMode === "unit" ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-muted-fg">
                    Cantidad actual *
                  </span>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </label>

                <label className="space-y-1 text-xs">
                  <span className="font-medium text-muted-fg">Unidades</span>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  >
                    {INVENTORY_UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="col-span-2 sm:col-span-1 space-y-1 text-xs">
                  <span className="font-medium text-muted-fg">
                    Valor por unidad ({settings.currency_code})
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    placeholder="Ej. 15000"
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </label>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-[11px] text-muted-fg">
                  Ideal para <strong>monómero (ml)</strong>, acetona, alcohol o
                  polímeros: registra el tamaño del envase y actualiza su nivel
                  visual (¾, ½, ¼) en 1 toque sin tener que medir con jeringa.
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">
                      Capacidad envase *
                    </span>
                    <input
                      type="number"
                      min={1}
                      step="any"
                      required
                      value={containerCapacity}
                      onChange={(e) => setContainerCapacity(e.target.value)}
                      placeholder="Ej. 240"
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">Unidad</span>
                    <select
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                    >
                      {INVENTORY_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">
                      Envases cerrados
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={sealedContainers}
                      onChange={(e) => setSealedContainers(e.target.value)}
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                    />
                  </label>

                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">
                      Valor por envase
                    </span>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={unitCost}
                      onChange={(e) => setUnitCost(e.target.value)}
                      placeholder="Ej. 65000"
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                    />
                  </label>
                </div>

                <div className="space-y-1.5">
                  <span className="block text-xs font-medium text-muted-fg">
                    Nivel actual del envase abierto:{" "}
                    <strong className="text-accent">
                      {openContainerPercent}% (
                      {formatQty(
                        ((Number(containerCapacity) || 0) *
                          openContainerPercent) /
                          100
                      )}{" "}
                      {unit})
                    </strong>
                  </span>
                  <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                    {VOLUME_LEVEL_PRESETS.map((p) => (
                      <button
                        key={p.pct}
                        type="button"
                        onClick={() => setOpenContainerPercent(p.pct)}
                        className={`rounded-xl border px-2 py-1.5 text-center text-xs font-semibold transition cursor-pointer ${
                          openContainerPercent === p.pct
                            ? "border-accent bg-accent text-accent-fg shadow-2xs"
                            : "border-border bg-surface text-fg hover:border-accent/50"
                        }`}
                      >
                        {p.label}
                        <span className="block text-[9px] font-normal opacity-80">
                          {p.hint}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Dates: Entry, Exit, Expiration */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted-fg">
                Fecha de entrada
              </span>
              <input
                type="date"
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs sm:text-sm text-fg focus:border-accent focus:outline-none"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted-fg">
                Fecha de salida (opcional)
              </span>
              <input
                type="date"
                value={exitDate}
                onChange={(e) => setExitDate(e.target.value)}
                className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs sm:text-sm text-fg focus:border-accent focus:outline-none"
              />
            </label>

            <label className="space-y-1 text-xs">
              <span className="font-medium text-muted-fg">
                Fecha de vencimiento
              </span>
              <input
                type="date"
                value={expirationDate}
                onChange={(e) => setExpirationDate(e.target.value)}
                className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs sm:text-sm text-fg focus:border-accent focus:outline-none"
              />
            </label>
          </div>

          {/* Low Stock Reminder Settings */}
          <div className="rounded-2xl border border-border bg-bg/40 p-3.5 space-y-3">
            <label className="flex items-center gap-2 text-xs font-semibold text-fg cursor-pointer">
              <input
                type="checkbox"
                checked={reminderEnabled}
                onChange={(e) => setReminderEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-accent"
              />
              <Bell className="h-3.5 w-3.5 text-accent" />
              Activar recordatorio de agotamiento de stock
            </label>

            {reminderEnabled && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-xs">
                  <span className="font-medium text-muted-fg">
                    Avisar cuando la cantidad total baje de ({unit})
                  </span>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={lowStockThreshold}
                    onChange={(e) => setLowStockThreshold(e.target.value)}
                    placeholder={trackingMode === "volume" ? "Ej. 120" : "Ej. 2"}
                    className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                  />
                </label>

                {trackingMode === "volume" && (
                  <label className="space-y-1 text-xs">
                    <span className="font-medium text-muted-fg">
                      O cuando el último envase abierto llegue a (%)
                    </span>
                    <select
                      value={lowStockPercentThreshold}
                      onChange={(e) =>
                        setLowStockPercentThreshold(Number(e.target.value))
                      }
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
                    >
                      <option value={50}>50% (Mitad del frasco)</option>
                      <option value={25}>25% (Un cuarto del frasco)</option>
                      <option value={10}>10% (Casi vacío)</option>
                    </select>
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Notes */}
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-muted-fg">
              Marca, proveedor o notas (opcional)
            </span>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Comprado en Distribuidora Belleza · Lote #24"
              maxLength={400}
              className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/70">
            <button
              type="button"
              onClick={closeFormModal}
              className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isPending || uploadingPhoto}
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2.5 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
            >
              {isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {editingItemId ? "Guardar cambios" : "Guardar insumo"}
            </button>
          </div>
        </form>
          </div>
        </div>
      )}

      {/* Section 3: Inventory Items Grid */}
      <CollapsibleSection
        title={`Inventario actual (${filteredItems.length})`}
        subtitle="Registra entradas, salidas o actualiza el % de productos líquidos en 1 toque."
        icon={<Package className="h-4 w-4" />}
        open={openList}
        onToggle={() => setOpenList((v) => !v)}
      >
        {filteredItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-bg/30 p-8 text-center space-y-2">
            <Package className="mx-auto h-8 w-8 text-muted-fg/60" />
            <p className="text-sm font-medium text-fg">
              {items.length === 0
                ? "Aún no tienes insumos registrados."
                : "No se encontraron insumos con este filtro."}
            </p>
            {items.length === 0 && (
              <button
                type="button"
                onClick={startNewItem}
                className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-semibold text-accent-fg cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                Agregar primer insumo
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 min-w-0">
            {filteredItems.map((item) => {
              const lowStock = isItemLowStock(item);
              const expState = getExpirationState(
                item.expiration_date,
                todayISO,
                soonISO
              );
              const isBusy = busyItemId === item.id;
              const isMovOpen = activeMovementCard?.itemId === item.id;

              return (
                <div
                  key={item.id}
                  className={`min-w-0 max-w-full overflow-hidden rounded-2xl border bg-bg/30 p-4 space-y-3 transition ${
                    lowStock
                      ? "border-amber-400/90 bg-amber-50/35"
                      : "border-border"
                  }`}
                >
                  {/* Top Row: Photo + Name + Edit/Delete */}
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="h-14 w-14 overflow-hidden rounded-2xl border border-border bg-surface flex items-center justify-center shrink-0">
                      {item.photo_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.photo_url}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      ) : item.tracking_mode === "volume" ? (
                        <Droplets className="h-6 w-6 text-accent/70" />
                      ) : (
                        <Package className="h-6 w-6 text-muted-fg/60" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <h4 className="text-sm sm:text-base font-semibold text-fg leading-snug break-words min-w-0">
                          {item.name}
                        </h4>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditItem(item)}
                            title="Editar insumo"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-muted-fg hover:border-accent hover:text-accent cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingItem(item)}
                            title="Eliminar insumo"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface text-muted-fg hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[10px] font-medium text-muted-fg">
                          {item.category}
                        </span>
                        {lowStock && (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-950">
                            <Bell className="h-2.5 w-2.5" />
                            {Number(item.quantity) <= 0
                              ? "Agotado"
                              : "Stock bajo"}
                          </span>
                        )}
                        {expState === "expired" && (
                          <span className="rounded-full border border-rose-400 bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-900">
                            Vencido
                          </span>
                        )}
                        {expState === "soon" && (
                          <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                            Vence pronto
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Stock Quantity & Cost Summary */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl border border-border/80 bg-surface px-3 py-2 min-w-0">
                      <p className="text-[10px] text-muted-fg">Disponible</p>
                      <p className="font-display text-lg font-bold text-fg truncate">
                        {formatQty(item.quantity)}{" "}
                        <span className="text-xs font-medium text-muted-fg">
                          {item.unit}
                        </span>
                      </p>
                    </div>
                    <div className="rounded-xl border border-border/80 bg-surface px-3 py-2 min-w-0">
                      <p className="text-[10px] text-muted-fg">
                        Valor{" "}
                        {item.tracking_mode === "volume"
                          ? "(por envase)"
                          : "(por unidad)"}
                      </p>
                      <p className="font-display text-lg font-semibold text-accent truncate">
                        {formatCurrency(
                          Number(item.unit_cost || 0),
                          settings.currency_code,
                          settings.currency_locale
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Volume Mode: Visual Level Gauge + 1-Tap Level Chips */}
                  {item.tracking_mode === "volume" && (
                    <div className="rounded-2xl border border-accent/25 bg-surface p-3 space-y-2.5 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px]">
                        <span className="inline-flex items-center gap-1 font-semibold text-fg">
                          <Droplets className="h-3.5 w-3.5 text-accent" />
                          Envase en uso: {item.open_container_percent}%
                        </span>
                        <span className="text-muted-fg">
                          Reserva:{" "}
                          <strong className="text-fg">
                            {item.sealed_containers} cerrado(s)
                          </strong>{" "}
                          × {formatQty(item.container_capacity || 0)}{" "}
                          {item.unit}
                        </span>
                      </div>

                      <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            item.open_container_percent <= 25
                              ? "bg-rose-500"
                              : item.open_container_percent <= 50
                              ? "bg-amber-500"
                              : "bg-emerald-500"
                          }`}
                          style={{ width: `${item.open_container_percent}%` }}
                        />
                      </div>

                      <div className="grid grid-cols-6 gap-1">
                        {VOLUME_LEVEL_PRESETS.map((p) => {
                          const active = item.open_container_percent === p.pct;
                          return (
                            <button
                              key={p.pct}
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleQuickVolumeLevel(item, p.pct)
                              }
                              className={`rounded-lg border py-1 text-center text-[10px] font-semibold transition cursor-pointer disabled:opacity-40 ${
                                active
                                  ? "border-accent bg-accent text-accent-fg"
                                  : "border-border bg-bg/50 text-fg hover:border-accent/60"
                              }`}
                            >
                              {p.label}
                            </button>
                          );
                        })}
                      </div>

                      {item.sealed_containers > 0 &&
                        item.open_container_percent <= 25 && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleOpenReserveContainer(item)}
                            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-accent/40 bg-accent/10 py-1.5 text-[11px] font-semibold text-accent hover:bg-accent hover:text-accent-fg transition cursor-pointer disabled:opacity-40"
                          >
                            <PackageOpen className="h-3.5 w-3.5" />
                            Abrir envase de reserva (reiniciar a 100%)
                          </button>
                        )}
                    </div>
                  )}

                  {/* Dates Strip */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-fg">
                    {item.entry_date && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3 text-emerald-600" />
                        Entrada: {item.entry_date}
                      </span>
                    )}
                    {item.exit_date && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3 w-3 text-amber-600" />
                        Salida: {item.exit_date}
                      </span>
                    )}
                    {item.expiration_date && (
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          expState === "expired"
                            ? "text-rose-700"
                            : expState === "soon"
                            ? "text-amber-800"
                            : ""
                        }`}
                      >
                        <Calendar className="h-3 w-3" />
                        Vence: {item.expiration_date}
                      </span>
                    )}
                  </div>

                  {item.notes && (
                    <p className="text-[11px] italic text-muted-fg break-words">
                      {item.notes}
                    </p>
                  )}

                  {/* Quick Entry / Exit Action Buttons */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openMovementBox(item, "entry")}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-600 hover:text-white transition cursor-pointer disabled:opacity-40"
                    >
                      <ArrowDownCircle className="h-3.5 w-3.5" />
                      Entrada
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openMovementBox(item, "exit")}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-950 hover:bg-amber-600 hover:text-white transition cursor-pointer disabled:opacity-40"
                    >
                      <ArrowUpCircle className="h-3.5 w-3.5" />
                      Salida
                    </button>
                  </div>

                  {/* Inline Entry / Exit Movement Mini-Form */}
                  {isMovOpen && activeMovementCard && (
                    <form
                      onSubmit={(e) => handleSubmitMovement(item, e)}
                      className="rounded-2xl border-2 border-accent bg-surface p-3 space-y-2.5 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-accent">
                          {activeMovementCard.type === "entry"
                            ? "Registrar entrada de stock"
                            : "Registrar salida / consumo"}
                        </span>
                        <button
                          type="button"
                          onClick={() => setActiveMovementCard(null)}
                          className="rounded-full p-1 text-muted-fg hover:bg-surface-muted cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {activeMovementCard.type === "entry" &&
                        item.tracking_mode === "volume" && (
                          <div className="grid grid-cols-2 rounded-lg border border-border bg-bg/40 p-0.5 text-[11px] font-medium">
                            <button
                              type="button"
                              onClick={() => setMovUseContainers(true)}
                              className={`rounded-md py-1 cursor-pointer ${
                                movUseContainers
                                  ? "bg-accent text-accent-fg"
                                  : "text-muted-fg"
                              }`}
                            >
                              Envases cerrados
                            </button>
                            <button
                              type="button"
                              onClick={() => setMovUseContainers(false)}
                              className={`rounded-md py-1 cursor-pointer ${
                                !movUseContainers
                                  ? "bg-accent text-accent-fg"
                                  : "text-muted-fg"
                              }`}
                            >
                              Cantidad ({item.unit})
                            </button>
                          </div>
                        )}

                      <div className="grid grid-cols-2 gap-2">
                        {activeMovementCard.type === "entry" &&
                        item.tracking_mode === "volume" &&
                        movUseContainers ? (
                          <label className="space-y-1 text-[11px]">
                            <span className="text-muted-fg">
                              Envases nuevos
                            </span>
                            <input
                              type="number"
                              min={1}
                              required
                              value={movContainers}
                              onChange={(e) => setMovContainers(e.target.value)}
                              className="w-full rounded-lg border border-border bg-bg/50 px-2.5 py-1.5 text-xs text-fg"
                            />
                          </label>
                        ) : (
                          <label className="space-y-1 text-[11px]">
                            <span className="text-muted-fg">
                              Cantidad ({item.unit})
                            </span>
                            <input
                              type="number"
                              min={0.1}
                              step="any"
                              required
                              value={movAmount}
                              onChange={(e) => setMovAmount(e.target.value)}
                              className="w-full rounded-lg border border-border bg-bg/50 px-2.5 py-1.5 text-xs text-fg"
                            />
                          </label>
                        )}

                        <label className="space-y-1 text-[11px]">
                          <span className="text-muted-fg">Fecha</span>
                          <input
                            type="date"
                            required
                            value={movDate}
                            onChange={(e) => setMovDate(e.target.value)}
                            className="w-full rounded-lg border border-border bg-bg/50 px-2 py-1.5 text-xs text-fg"
                          />
                        </label>
                      </div>

                      {activeMovementCard.type === "entry" && (
                        <label className="block space-y-1 text-[11px]">
                          <span className="text-muted-fg">
                            Nuevo valor unitario / envase (opcional)
                          </span>
                          <input
                            type="number"
                            min={0}
                            step="any"
                            value={movCost}
                            onChange={(e) => setMovCost(e.target.value)}
                            placeholder="Dejar vacío para conservar"
                            className="w-full rounded-lg border border-border bg-bg/50 px-2.5 py-1.5 text-xs text-fg"
                          />
                        </label>
                      )}

                      <input
                        type="text"
                        value={movNotes}
                        onChange={(e) => setMovNotes(e.target.value)}
                        placeholder="Nota breve (ej. Compra mayo, uso diario...)"
                        className="w-full rounded-lg border border-border bg-bg/50 px-2.5 py-1.5 text-xs text-fg"
                      />

                      <button
                        type="submit"
                        disabled={isBusy}
                        className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-accent py-2 text-xs font-semibold text-accent-fg hover:opacity-90 disabled:opacity-50 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Confirmar{" "}
                        {activeMovementCard.type === "entry"
                          ? "entrada"
                          : "salida"}
                      </button>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CollapsibleSection>

      {/* Section 4: Movement History (Kardex) */}
      <CollapsibleSection
        title={`Historial de entradas y salidas (${movements.length})`}
        subtitle="Últimos movimientos registrados en el inventario."
        icon={<History className="h-4 w-4" />}
        open={openHistory}
        onToggle={() => setOpenHistory((v) => !v)}
      >
        {movements.length === 0 ? (
          <p className="text-xs text-muted-fg">
            Aún no hay movimientos registrados. Cuando agregues o descuentas
            stock aparecerán aquí.
          </p>
        ) : (
          <div className="divide-y divide-border/65 min-w-0">
            {movements.map((m) => {
              const isEntry = m.movement_type === "entry";
              const isExit = m.movement_type === "exit";
              return (
                <div
                  key={m.id}
                  className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs min-w-0"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          isEntry
                            ? "bg-emerald-50 border border-emerald-300 text-emerald-900"
                            : isExit
                            ? "bg-amber-50 border border-amber-300 text-amber-950"
                            : "bg-sky-50 border border-sky-300 text-sky-900"
                        }`}
                      >
                        {isEntry
                          ? "Entrada"
                          : isExit
                          ? "Salida"
                          : "Nivel"}
                      </span>
                      <span className="font-semibold text-fg break-words">
                        {m.item_name}
                      </span>
                      <span className="text-[11px] text-muted-fg">
                        · {m.movement_date}
                      </span>
                    </div>
                    {m.notes && (
                      <p className="text-[11px] text-muted-fg break-words">
                        {m.notes}
                      </p>
                    )}
                  </div>

                  <div className="text-right shrink-0">
                    <p
                      className={`font-semibold ${
                        Number(m.quantity_delta) > 0
                          ? "text-emerald-700"
                          : Number(m.quantity_delta) < 0
                          ? "text-amber-800"
                          : "text-muted-fg"
                      }`}
                    >
                      {Number(m.quantity_delta) > 0 ? "+" : ""}
                      {formatQty(m.quantity_delta)} {m.item_unit}
                    </p>
                    <p className="text-[10px] text-muted-fg">
                      Saldo: {formatQty(m.resulting_quantity)} {m.item_unit}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CollapsibleSection>

      {/* Delete Item Confirmation Modal */}
      {deletingItem && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 sm:items-center sm:p-4 backdrop-blur-xs"
          onClick={() => !isPending && setDeletingItem(null)}
        >
          <div
            className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-rose-300/80 bg-surface p-5 sm:p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-100 text-rose-700">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-rose-700">
                  Confirmar eliminación
                </p>
                <h3 className="font-display text-2xl font-semibold text-fg">
                  ¿Eliminar insumo?
                </h3>
              </div>
            </div>
            <p className="text-xs text-muted-fg leading-relaxed">
              Se eliminará{" "}
              <strong className="text-fg">{deletingItem.name}</strong> y su
              historial de entradas y salidas. Esta acción no se puede deshacer.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setDeletingItem(null)}
                className="rounded-xl border border-border px-4 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50 cursor-pointer"
              >
                {isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Sí, eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
