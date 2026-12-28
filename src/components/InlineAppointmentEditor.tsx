"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  AlertCircle,
  Ban,
  Bell,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Loader2,
  Minus,
  Plus,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  formatDateSpanish,
  formatTime12h,
  isWorkingDay,
  minutesToTime,
  timeToMinutes,
} from "@/lib/availability";
import { formatCurrency, formatDuration } from "@/lib/themes";
import { sortServicesList } from "@/lib/service-sort";
import { getColombianHoliday } from "@/lib/colombian-holidays";
import { adminModifyAppointmentAction } from "@/app/admin/actions";
import type {
  Appointment,
  AppointmentStatus,
  BlockedDate,
  BusySlot,
  Service,
  SiteSettings,
} from "@/lib/types";

interface InlineAppointmentEditorProps {
  appointment: Appointment;
  services: Service[];
  blockedDates: BlockedDate[];
  settings: SiteSettings;
  onCancel: () => void;
  onSaved: (updated: Appointment) => void;
}

interface AdminQuickSlot {
  startTime: string;
  startLabel: string;
  isBlocked: boolean;
  isBusy: boolean;
}

function normalizeTimeHHMMSS(raw: string): string {
  return minutesToTime(timeToMinutes(raw));
}

export function InlineAppointmentEditor({
  appointment,
  services,
  blockedDates,
  settings,
  onCancel,
  onSaved,
}: InlineAppointmentEditorProps) {
  const sortMode = settings.service_sort_mode ?? "price_desc";

  const mainServices = useMemo(
    () =>
      sortServicesList(
        services.filter((s) => s.category === "main" && s.is_active),
        sortMode
      ),
    [services, sortMode]
  );

  const addonServices = useMemo(
    () =>
      sortServicesList(
        services.filter((s) => s.category === "addon" && s.is_active),
        sortMode
      ),
    [services, sortMode]
  );

  const [clientName, setClientName] = useState(appointment.client_name);
  const [clientEmail, setClientEmail] = useState(appointment.client_email);
  const [selectedDate, setSelectedDate] = useState(appointment.appointment_date);
  const [selectedStartTime, setSelectedStartTime] = useState(() =>
    normalizeTimeHHMMSS(appointment.start_time)
  );
  const [status, setStatus] = useState<AppointmentStatus>(appointment.status);
  const [notes, setNotes] = useState(appointment.notes ?? "");
  const [notifyClient, setNotifyClient] = useState(
    appointment.status === "pending" || appointment.status === "confirmed"
  );
  const [showQuickSlots, setShowQuickSlots] = useState(false);
  const [showAddons, setShowAddons] = useState(
    Array.isArray(appointment.addons) && appointment.addons.length > 0
  );

  const [mainQty, setMainQty] = useState<Record<string, number>>(() => {
    const next: Record<string, number> = {};
    if (
      Array.isArray(appointment.selected_services) &&
      appointment.selected_services.length > 0
    ) {
      for (const item of appointment.selected_services) {
        if (mainServices.some((s) => s.id === item.id)) {
          next[item.id] = Math.max(1, item.quantity || 1);
        }
      }
    } else if (
      appointment.main_service_id &&
      mainServices.some((s) => s.id === appointment.main_service_id)
    ) {
      next[appointment.main_service_id] = 1;
    }
    if (Object.keys(next).length === 0 && mainServices[0]) {
      next[mainServices[0].id] = 1;
    }
    return next;
  });

  const [addonQty, setAddonQty] = useState<Record<string, number>>(() => {
    const next: Record<string, number> = {};
    if (Array.isArray(appointment.addons)) {
      for (const a of appointment.addons) {
        if (addonServices.some((s) => s.id === a.id)) {
          next[a.id] = a.quantity;
        }
      }
    }
    return next;
  });

  const [busySlots, setBusySlots] = useState<BusySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Informational busy slot indicators for the chosen date (never blocks admin)
  useEffect(() => {
    if (!selectedDate) return;
    let active = true;
    async function load() {
      setLoadingSlots(true);
      const supabase = createClient();
      const { data } = await supabase
        .from("appointments")
        .select("id, start_time, end_time")
        .eq("appointment_date", selectedDate)
        .neq("status", "cancelled")
        .neq("id", appointment.id);
      if (!active) return;
      setBusySlots(
        Array.isArray(data)
          ? data.map((row) => ({
              start_time: row.start_time,
              end_time: row.end_time,
            }))
          : []
      );
      setLoadingSlots(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [selectedDate, appointment.id]);

  const selectedMainList = useMemo(
    () =>
      mainServices
        .map((s) => ({ service: s, quantity: mainQty[s.id] ?? 0 }))
        .filter((i) => i.quantity > 0),
    [mainServices, mainQty]
  );

  const selectedAddonsList = useMemo(
    () =>
      addonServices
        .map((s) => ({ service: s, quantity: addonQty[s.id] ?? 0 }))
        .filter((i) => i.quantity > 0),
    [addonServices, addonQty]
  );

  const totalDuration = useMemo(() => {
    const base = selectedMainList.reduce(
      (sum, item) => sum + item.service.duration_minutes * item.quantity,
      0
    );
    const extra = selectedAddonsList.reduce(
      (sum, item) => sum + item.service.duration_minutes * item.quantity,
      0
    );
    return base + extra;
  }, [selectedMainList, selectedAddonsList]);

  const subtotalPrice = useMemo(() => {
    const base = selectedMainList.reduce(
      (sum, item) => sum + Number(item.service.price) * item.quantity,
      0
    );
    const extra = selectedAddonsList.reduce(
      (sum, item) => sum + Number(item.service.price) * item.quantity,
      0
    );
    return base + extra;
  }, [selectedMainList, selectedAddonsList]);

  const preservedDiscount = useMemo(() => {
    const disc = Math.max(0, Number(appointment.discount_amount) || 0);
    return Math.min(disc, subtotalPrice);
  }, [appointment.discount_amount, subtotalPrice]);

  const totalPrice = Math.max(0, subtotalPrice - preservedDiscount);

  const blockedForDate = useMemo(
    () => blockedDates.filter((b) => b.blocked_date === selectedDate),
    [blockedDates, selectedDate]
  );
  const fullDayBlock = useMemo(
    () => blockedForDate.find((b) => !b.start_time && !b.end_time) ?? null,
    [blockedForDate]
  );
  const blockedTimeRanges = useMemo(
    () =>
      blockedForDate
        .filter((b) => b.start_time && b.end_time)
        .map((b) => ({
          start: timeToMinutes(b.start_time!),
          end: timeToMinutes(b.end_time!),
          reason: b.reason,
        })),
    [blockedForDate]
  );

  const isDateWorking = useMemo(
    () => isWorkingDay(selectedDate, settings.working_days),
    [selectedDate, settings.working_days]
  );
  const colombianHoliday = useMemo(
    () => getColombianHoliday(selectedDate),
    [selectedDate]
  );

  const quickSlots = useMemo<AdminQuickSlot[]>(() => {
    const step = Math.max(15, settings.slot_interval_minutes || 30);
    const workStart = timeToMinutes(settings.work_start_time || "09:00:00");
    const workEnd = timeToMinutes(settings.work_end_time || "18:00:00");
    const startMin = Math.min(workStart, 7 * 60);
    const endMin = Math.max(workEnd, 20 * 60);
    const dur = Math.max(15, totalDuration || 30);

    const busyIntervals = busySlots.map((slot) => ({
      start: timeToMinutes(slot.start_time),
      end: timeToMinutes(slot.end_time),
    }));

    const list: AdminQuickSlot[] = [];
    for (let cursor = startMin; cursor <= endMin; cursor += step) {
      const candidateEnd = cursor + dur;
      const isBlocked =
        Boolean(fullDayBlock) ||
        blockedTimeRanges.some((b) => cursor < b.end && candidateEnd > b.start);
      const isBusy = busyIntervals.some(
        (b) => cursor < b.end && candidateEnd > b.start
      );
      const startTime = minutesToTime(cursor);
      list.push({
        startTime,
        startLabel: formatTime12h(startTime),
        isBlocked,
        isBusy,
      });
    }
    return list;
  }, [
    settings.slot_interval_minutes,
    settings.work_start_time,
    settings.work_end_time,
    totalDuration,
    busySlots,
    fullDayBlock,
    blockedTimeRanges,
  ]);

  const selectedTimeInfo = useMemo(() => {
    if (!selectedStartTime) return null;
    const startMin = timeToMinutes(selectedStartTime);
    const dur = Math.max(15, totalDuration || 30);
    const endMin = Math.min(23 * 60 + 59, startMin + dur);
    const endTime = minutesToTime(endMin);
    const overlapsBlock =
      Boolean(fullDayBlock) ||
      blockedTimeRanges.some((b) => startMin < b.end && endMin > b.start);
    const overlapsBusy = busySlots.some(
      (b) =>
        startMin < timeToMinutes(b.end_time) &&
        endMin > timeToMinutes(b.start_time)
    );
    return {
      startLabel: formatTime12h(selectedStartTime),
      endLabel: formatTime12h(endTime),
      overlapsBlock,
      overlapsBusy,
    };
  }, [
    selectedStartTime,
    totalDuration,
    fullDayBlock,
    blockedTimeRanges,
    busySlots,
  ]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedMainList.length === 0 || !selectedStartTime) {
      setError("Selecciona al menos un servicio principal y una hora.");
      return;
    }
    setError(null);

    startTransition(async () => {
      const res = await adminModifyAppointmentAction({
        appointmentId: appointment.id,
        clientName,
        clientEmail,
        mainServices: selectedMainList.map((item) => ({
          id: item.service.id,
          quantity: item.quantity,
        })),
        addons: selectedAddonsList.map((item) => ({
          id: item.service.id,
          quantity: item.quantity,
        })),
        appointmentDate: selectedDate,
        startTime: selectedStartTime,
        status,
        notes,
        notifyClient,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }
      onSaved(res.appointment);
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="min-w-0 max-w-full overflow-hidden rounded-2xl border-2 border-accent bg-surface p-4 sm:p-5 shadow-md space-y-4"
    >
      {/* Editor Header */}
      <div className="flex items-start justify-between gap-2 border-b border-border/65 pb-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
            Editando cita en tarjeta · Modo sin restricciones
          </p>
          <p className="mt-0.5 text-sm font-semibold text-fg break-words">
            {appointment.client_name} ·{" "}
            <span className="capitalize font-normal text-muted-fg">
              {formatDateSpanish(appointment.appointment_date)}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cerrar editor de cita"
          className="rounded-full p-1.5 text-muted-fg hover:bg-surface-muted shrink-0 cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-900">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words">{error}</span>
        </div>
      )}

      {/* Client & Status */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
        <label className="space-y-1 text-xs min-w-0">
          <span className="font-medium text-muted-fg">Nombre clienta</span>
          <input
            type="text"
            required
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs sm:text-sm text-fg focus:border-accent focus:outline-none"
          />
        </label>

        <label className="space-y-1 text-xs min-w-0">
          <span className="font-medium text-muted-fg">Correo electrónico</span>
          <input
            type="email"
            value={clientEmail}
            onChange={(e) => setClientEmail(e.target.value)}
            placeholder="correo@ejemplo.com"
            className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs sm:text-sm text-fg focus:border-accent focus:outline-none"
          />
        </label>

        <label className="space-y-1 text-xs min-w-0">
          <span className="font-medium text-muted-fg">Estado de la cita</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
            className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs sm:text-sm font-medium text-fg focus:border-accent focus:outline-none"
          >
            <option value="pending">Pendiente</option>
            <option value="confirmed">Confirmada</option>
            <option value="completed">Completada</option>
            <option value="cancelled">Cancelada</option>
          </select>
        </label>
      </div>

      {/* Date & Unrestricted Time Picker */}
      <div className="rounded-2xl border border-border bg-bg/35 p-3 space-y-2.5 min-w-0">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="space-y-1 text-xs min-w-0">
            <span className="inline-flex items-center gap-1 font-medium text-muted-fg">
              <Calendar className="h-3.5 w-3.5 text-accent" />
              Fecha de la cita
            </span>
            <input
              type="date"
              required
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs sm:text-sm text-fg focus:border-accent focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs min-w-0">
            <span className="inline-flex items-center gap-1 font-medium text-muted-fg">
              <Clock className="h-3.5 w-3.5 text-accent" />
              Hora de inicio (libre)
            </span>
            <input
              type="time"
              required
              value={selectedStartTime ? selectedStartTime.slice(0, 5) : "09:00"}
              onChange={(e) => {
                if (e.target.value) {
                  setSelectedStartTime(`${e.target.value}:00`);
                }
              }}
              className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-xs sm:text-sm font-semibold text-fg focus:border-accent focus:outline-none"
            />
          </label>
        </div>

        {/* Informational notices (never blocking) */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          {selectedTimeInfo && (
            <span className="inline-flex items-center gap-1 rounded-full bg-accent/12 px-2.5 py-0.5 font-semibold text-accent">
              {selectedTimeInfo.startLabel} – {selectedTimeInfo.endLabel} (
              {formatDuration(totalDuration || 30)})
            </span>
          )}
          {!isDateWorking && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-amber-900">
              <Ban className="h-3 w-3" /> Día no laborable (permitido)
            </span>
          )}
          {colombianHoliday && (
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 text-sky-900">
              Festivo: {colombianHoliday.name}
            </span>
          )}
          {selectedTimeInfo?.overlapsBlock && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 px-2 py-0.5 text-amber-950">
              <Ban className="h-3 w-3" /> En horario bloqueado (permitido)
            </span>
          )}
          {selectedTimeInfo?.overlapsBusy && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-rose-900">
              Cruce con otra cita (permitido)
            </span>
          )}
        </div>

        {/* Toggle quick slot chips */}
        <div>
          <button
            type="button"
            onClick={() => setShowQuickSlots((v) => !v)}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-accent hover:underline cursor-pointer"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                showQuickSlots ? "rotate-180" : ""
              }`}
            />
            {showQuickSlots
              ? "Ocultar horarios rápidos"
              : "Elegir hora desde cuadrícula rápida"}
          </button>

          {showQuickSlots && (
            <div className="mt-2">
              {loadingSlots ? (
                <p className="inline-flex items-center gap-1.5 text-[11px] text-muted-fg">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Cargando referencias del día...
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 max-h-36 overflow-y-auto pr-0.5">
                  {quickSlots.map((slot) => {
                    const active = selectedStartTime === slot.startTime;
                    return (
                      <button
                        key={slot.startTime}
                        type="button"
                        onClick={() => setSelectedStartTime(slot.startTime)}
                        className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                          active
                            ? "border-accent bg-accent text-accent-fg font-semibold"
                            : slot.isBusy
                            ? "border-rose-300/80 bg-rose-50/70 text-rose-900"
                            : slot.isBlocked
                            ? "border-amber-300 bg-amber-50/70 text-amber-950"
                            : "border-border bg-surface text-fg hover:border-accent/60"
                        }`}
                      >
                        <span className="block truncate">{slot.startLabel}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Services Selection */}
      <div className="space-y-2 min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-fg">
          Servicios principales ({selectedMainList.length} seleccionado
          {selectedMainList.length === 1 ? "" : "s"})
        </p>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 max-h-48 overflow-y-auto pr-0.5">
          {mainServices.map((svc) => {
            const qty = mainQty[svc.id] ?? 0;
            return (
              <div
                key={svc.id}
                className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition min-w-0 ${
                  qty > 0
                    ? "border-accent bg-accent/10"
                    : "border-border bg-bg/40"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold text-fg">{svc.name}</p>
                  <p className="truncate text-[10px] text-muted-fg">
                    {formatDuration(svc.duration_minutes)} ·{" "}
                    {formatCurrency(
                      Number(svc.price),
                      settings.currency_code,
                      settings.currency_locale
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {qty > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setMainQty((prev) => {
                          const next = { ...prev };
                          if (qty <= 1) delete next[svc.id];
                          else next[svc.id] = qty - 1;
                          return next;
                        })
                      }
                      className="flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface text-fg hover:border-accent cursor-pointer"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                  )}
                  {qty > 0 && (
                    <span className="w-4 text-center text-xs font-bold text-accent">
                      {qty}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setMainQty((prev) => ({
                        ...prev,
                        [svc.id]: Math.min(5, (prev[svc.id] ?? 0) + 1),
                      }))
                    }
                    className={`flex h-6 w-6 items-center justify-center rounded-full cursor-pointer ${
                      qty > 0
                        ? "bg-accent text-accent-fg"
                        : "border border-border bg-surface text-fg hover:border-accent"
                    }`}
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Collapsible Addons */}
      {addonServices.length > 0 && (
        <div className="space-y-2 min-w-0">
          <button
            type="button"
            onClick={() => setShowAddons((v) => !v)}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-accent hover:underline cursor-pointer"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                showAddons ? "rotate-180" : ""
              }`}
            />
            Adicionales / diseños ({selectedAddonsList.length} seleccionado
            {selectedAddonsList.length === 1 ? "" : "s"})
          </button>

          {showAddons && (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 max-h-44 overflow-y-auto pr-0.5">
              {addonServices.map((svc) => {
                const qty = addonQty[svc.id] ?? 0;
                const maxQ = svc.allow_quantity ? 10 : 1;
                return (
                  <div
                    key={svc.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition min-w-0 ${
                      qty > 0
                        ? "border-accent bg-accent/10"
                        : "border-border bg-bg/40"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-fg">{svc.name}</p>
                      <p className="truncate text-[10px] text-muted-fg">
                        +{formatDuration(svc.duration_minutes)} ·{" "}
                        {formatCurrency(
                          Number(svc.price),
                          settings.currency_code,
                          settings.currency_locale
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {qty > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setAddonQty((prev) => {
                              const next = { ...prev };
                              if (qty <= 1) delete next[svc.id];
                              else next[svc.id] = qty - 1;
                              return next;
                            })
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface text-fg hover:border-accent cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                      )}
                      {qty > 0 && (
                        <span className="w-4 text-center text-xs font-bold text-accent">
                          {qty}
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={qty >= maxQ}
                        onClick={() =>
                          setAddonQty((prev) => ({
                            ...prev,
                            [svc.id]: Math.min(maxQ, (prev[svc.id] ?? 0) + 1),
                          }))
                        }
                        className={`flex h-6 w-6 items-center justify-center rounded-full cursor-pointer disabled:opacity-40 ${
                          qty > 0
                            ? "bg-accent text-accent-fg"
                            : "border border-border bg-surface text-fg hover:border-accent"
                        }`}
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Notes & Notification Toggle */}
      <div className="space-y-2.5">
        <label className="block space-y-1 text-xs">
          <span className="font-medium text-muted-fg">Notas de la reserva</span>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Preferencias, referencias o comentarios..."
            maxLength={500}
            className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-xs sm:text-sm text-fg focus:border-accent focus:outline-none"
          />
        </label>

        <label className="flex items-center gap-2 rounded-xl border border-border/80 bg-bg/40 px-3 py-2 text-xs text-fg cursor-pointer">
          <input
            type="checkbox"
            checked={notifyClient}
            onChange={(e) => setNotifyClient(e.target.checked)}
            className="h-4 w-4 rounded border-border accent-accent shrink-0"
          />
          <Bell className="h-3.5 w-3.5 text-accent shrink-0" />
          <span className="min-w-0 break-words">
            Notificar cambios a la clienta por correo y push
          </span>
        </label>
      </div>

      {/* Footer Summary & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-3">
        <div className="text-xs min-w-0">
          <span className="text-muted-fg">Total actualizado: </span>
          <strong className="text-sm font-bold text-accent">
            {formatCurrency(
              totalPrice,
              settings.currency_code,
              settings.currency_locale
            )}
          </strong>
          <span className="text-muted-fg">
            {" "}
            · {formatDuration(totalDuration)}
          </span>
          {preservedDiscount > 0 && (
            <span className="ml-1.5 text-[11px] text-emerald-700 font-medium">
              (Incluye desc.{" "}
              {formatCurrency(
                preservedDiscount,
                settings.currency_code,
                settings.currency_locale
              )}
              )
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-border px-3.5 py-2 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={isPending || selectedMainList.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-accent-fg shadow-xs hover:opacity-90 disabled:opacity-50 cursor-pointer"
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
            Guardar cambios
          </button>
        </div>
      </div>
    </form>
  );
}
