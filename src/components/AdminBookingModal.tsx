"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import {
  AlertCircle,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  Minus,
  Plus,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  computeAvailableSlots,
  formatDateSpanish,
  formatTime12h,
  getLocalTodayISO,
  minutesToTime,
  timeToMinutes,
} from "@/lib/availability";
import { formatCurrency, formatDuration } from "@/lib/themes";
import { sortServicesList } from "@/lib/service-sort";
import { getColombianHoliday } from "@/lib/colombian-holidays";
import {
  adminBookOrRescheduleAppointmentAction,
  adminModifyAppointmentAction,
} from "@/app/admin/actions";
import type {
  Appointment,
  AppointmentStatus,
  BlockedDate,
  BusySlot,
  ClientDirectoryEntry,
  Service,
  SiteSettings,
} from "@/lib/types";

interface AdminBookingModalProps {
  open: boolean;
  onClose: () => void;
  rescheduleFrom?: Appointment | null;
  editingAppointment?: Appointment | null;
  prefilledClient?: Pick<
    ClientDirectoryEntry,
    "id" | "full_name" | "email"
  > | null;
  services: Service[];
  blockedDates: BlockedDate[];
  settings: SiteSettings;
  onSuccess: (
    appointment: Appointment,
    mode: "created" | "rescheduled" | "modified"
  ) => void;
}

function normalizeTimeHHMMSS(raw: string): string {
  const mins = timeToMinutes(raw);
  return minutesToTime(mins);
}

export function AdminBookingModal({
  open,
  onClose,
  rescheduleFrom,
  editingAppointment,
  prefilledClient,
  services,
  blockedDates,
  settings,
  onSuccess,
}: AdminBookingModalProps) {
  const sortMode = settings.service_sort_mode ?? "price_desc";
  const isEditing = Boolean(editingAppointment);
  const isClientLocked = Boolean(prefilledClient) && !isEditing;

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

  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [mainQty, setMainQty] = useState<Record<string, number>>({});
  const [addonQty, setAddonQty] = useState<Record<string, number>>({});
  const [selectedDate, setSelectedDate] = useState(getLocalTodayISO());
  const [busySlots, setBusySlots] = useState<BusySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedStartTime, setSelectedStartTime] = useState("");
  const [bookingStatus, setBookingStatus] =
    useState<AppointmentStatus>("confirmed");
  const [notes, setNotes] = useState("");
  const [notifyClientOnEdit, setNotifyClientOnEdit] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Initialize form whenever modal opens or target changes
  useEffect(() => {
    if (!open) return;
    setError(null);

    const sourceAppt = editingAppointment ?? rescheduleFrom ?? null;

    if (sourceAppt) {
      setClientName(sourceAppt.client_name);
      setClientEmail(sourceAppt.client_email);

      const nextMain: Record<string, number> = {};
      if (
        Array.isArray(sourceAppt.selected_services) &&
        sourceAppt.selected_services.length > 0
      ) {
        for (const item of sourceAppt.selected_services) {
          if (mainServices.some((s) => s.id === item.id)) {
            nextMain[item.id] = Math.max(1, item.quantity || 1);
          }
        }
      } else if (
        sourceAppt.main_service_id &&
        mainServices.some((s) => s.id === sourceAppt.main_service_id)
      ) {
        nextMain[sourceAppt.main_service_id] = 1;
      }
      if (Object.keys(nextMain).length === 0 && mainServices[0]) {
        nextMain[mainServices[0].id] = 1;
      }
      setMainQty(nextMain);

      const nextAddons: Record<string, number> = {};
      if (Array.isArray(sourceAppt.addons)) {
        for (const a of sourceAppt.addons) {
          if (addonServices.some((s) => s.id === a.id)) {
            nextAddons[a.id] = a.quantity;
          }
        }
      }
      setAddonQty(nextAddons);

      if (editingAppointment) {
        // Keep exact original date and start_time when editing an existing appointment
        setSelectedDate(editingAppointment.appointment_date);
        setSelectedStartTime(normalizeTimeHHMMSS(editingAppointment.start_time));
        setBookingStatus(editingAppointment.status);
        setNotifyClientOnEdit(
          editingAppointment.status === "pending" ||
            editingAppointment.status === "confirmed"
        );
      } else {
        setSelectedDate(
          sourceAppt.appointment_date >= getLocalTodayISO()
            ? sourceAppt.appointment_date
            : getLocalTodayISO()
        );
        setSelectedStartTime("");
        setBookingStatus("confirmed");
        setNotifyClientOnEdit(true);
      }
      setNotes(sourceAppt.notes ?? "");
    } else if (prefilledClient) {
      setClientName(prefilledClient.full_name);
      setClientEmail(prefilledClient.email);
      setMainQty({});
      setAddonQty({});
      setSelectedDate(getLocalTodayISO());
      setSelectedStartTime("");
      setNotes("");
      setBookingStatus("confirmed");
      setNotifyClientOnEdit(true);
    } else {
      setClientName("");
      setClientEmail("");
      setMainQty({});
      setAddonQty({});
      setSelectedDate(getLocalTodayISO());
      setSelectedStartTime("");
      setNotes("");
      setBookingStatus("confirmed");
      setNotifyClientOnEdit(true);
    }
  }, [
    open,
    editingAppointment,
    rescheduleFrom,
    prefilledClient,
    mainServices,
    addonServices,
  ]);

  // Fetch busy slots for selected date (excluding the appointment currently being edited)
  useEffect(() => {
    if (!open || !selectedDate) return;
    let active = true;
    async function load() {
      setLoadingSlots(true);
      // Preserve pre-selected original time when editing on its original date
      if (
        !editingAppointment ||
        selectedDate !== editingAppointment.appointment_date
      ) {
        setSelectedStartTime("");
      }

      const supabase = createClient();
      if (editingAppointment) {
        const { data } = await supabase
          .from("appointments")
          .select("id, start_time, end_time")
          .eq("appointment_date", selectedDate)
          .neq("status", "cancelled")
          .neq("id", editingAppointment.id);
        if (!active) return;
        setBusySlots(
          Array.isArray(data)
            ? data.map((row) => ({
                start_time: row.start_time,
                end_time: row.end_time,
              }))
            : []
        );
      } else {
        const { data } = await supabase.rpc("get_busy_slots", {
          p_date: selectedDate,
        });
        if (!active) return;
        setBusySlots(Array.isArray(data) ? (data as BusySlot[]) : []);
      }
      setLoadingSlots(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [open, selectedDate, editingAppointment]);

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
    if (!editingAppointment) return 0;
    const disc = Math.max(0, Number(editingAppointment.discount_amount) || 0);
    return Math.min(disc, subtotalPrice);
  }, [editingAppointment, subtotalPrice]);

  const totalPrice = Math.max(0, subtotalPrice - preservedDiscount);

  const blockedForDate = useMemo(
    () => blockedDates.filter((b) => b.blocked_date === selectedDate),
    [blockedDates, selectedDate]
  );
  const isFullDayBlocked = blockedForDate.some(
    (b) => !b.start_time && !b.end_time
  );
  const blockedTimeSlots = blockedForDate
    .filter((b) => b.start_time && b.end_time)
    .map((b) => ({ start_time: b.start_time!, end_time: b.end_time! }));

  const colombianHoliday = useMemo(
    () => getColombianHoliday(selectedDate),
    [selectedDate]
  );

  // Admin completely bypasses min/max advance notice limits and Colombian holiday blocks!
  const availableSlots = useMemo(() => {
    const computed = computeAvailableSlots({
      selectedDate,
      totalDurationMinutes: totalDuration,
      busySlots,
      blockedTimeSlots,
      workingDays: settings.working_days,
      workStartTime: settings.work_start_time,
      workEndTime: settings.work_end_time,
      intervalMinutes: settings.slot_interval_minutes,
      isBlockedDate: isFullDayBlocked,
      bypassNoticeLimits: true,
    });

    // When editing a cancelled appointment on its original date, always keep its original start time selectable
    if (
      editingAppointment &&
      bookingStatus === "cancelled" &&
      selectedDate === editingAppointment.appointment_date
    ) {
      const origStart = normalizeTimeHHMMSS(editingAppointment.start_time);
      if (!computed.some((s) => s.startTime === origStart)) {
        const endTime = minutesToTime(
          timeToMinutes(origStart) + Math.max(15, totalDuration)
        );
        return [
          {
            startTime: origStart,
            endTime,
            startLabel: `${formatTime12h(origStart)} (original)`,
            endLabel: formatTime12h(endTime),
          },
          ...computed,
        ];
      }
    }

    return computed;
  }, [
    selectedDate,
    totalDuration,
    busySlots,
    blockedTimeSlots,
    settings.working_days,
    settings.work_start_time,
    settings.work_end_time,
    settings.slot_interval_minutes,
    isFullDayBlocked,
    editingAppointment,
    bookingStatus,
  ]);

  // If currently selected start time is no longer in availableSlots after changing duration, clear it
  useEffect(() => {
    if (!open || loadingSlots || !selectedStartTime) return;
    if (
      availableSlots.length > 0 &&
      !availableSlots.some((s) => s.startTime === selectedStartTime)
    ) {
      setSelectedStartTime("");
    }
  }, [open, loadingSlots, availableSlots, selectedStartTime]);

  if (!open) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedMainList.length === 0 || !selectedStartTime) return;
    setError(null);

    startTransition(async () => {
      if (editingAppointment) {
        const res = await adminModifyAppointmentAction({
          appointmentId: editingAppointment.id,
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
          status: bookingStatus,
          notes,
          notifyClient: notifyClientOnEdit,
        });

        if (!res.ok) {
          setError(res.error);
          return;
        }

        onSuccess(res.appointment, "modified");
        onClose();
        return;
      }

      const res = await adminBookOrRescheduleAppointmentAction({
        clientId: prefilledClient?.id ?? rescheduleFrom?.client_id ?? null,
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
        status: bookingStatus === "pending" ? "pending" : "confirmed",
        notes,
      });

      if (!res.ok) {
        setError(res.error);
        return;
      }

      onSuccess(
        res.appointment,
        rescheduleFrom ? "rescheduled" : "created"
      );
      onClose();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-accent/35 bg-surface shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent">
              {isEditing
                ? "Edición completa · Modo Admin"
                : isClientLocked
                ? "Clienta registrada · Notificación automática"
                : "Sin límite de antelación · Modo Admin"}
            </p>
            <h2 className="font-display text-2xl font-semibold text-fg">
              {isEditing
                ? "Modificar reserva"
                : rescheduleFrom
                ? "Reagendar cita"
                : isClientLocked
                ? "Agendar cita a clienta"
                : "Agendar nueva cita"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-muted-fg hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-5">
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Client details (read-only when booking from Client Directory) */}
          <div className="space-y-2">
            {isClientLocked && (
              <div className="flex items-center gap-2 rounded-xl border border-accent/30 bg-accent/10 px-3 py-2 text-[11px] text-fg">
                <Lock className="h-3.5 w-3.5 shrink-0 text-accent" />
                <span>
                  Datos de clienta en <strong>solo lectura</strong>. Al agendar,
                  se le enviará notificación automática por correo y alerta push.
                </span>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-fg">
                  <span>Nombre de la clienta</span>
                  {isClientLocked && (
                    <Lock className="h-3 w-3 text-accent" aria-hidden="true" />
                  )}
                </label>
                <input
                  type="text"
                  required
                  readOnly={isClientLocked}
                  value={clientName}
                  onChange={(e) => {
                    if (!isClientLocked) setClientName(e.target.value);
                  }}
                  placeholder="Ej. Laura Martínez"
                  className={`w-full rounded-xl border border-border px-3 py-2 text-sm focus:outline-none ${
                    isClientLocked
                      ? "bg-surface-muted/80 text-muted-fg cursor-not-allowed select-none"
                      : "bg-bg/50 text-fg focus:border-accent"
                  }`}
                />
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1 text-xs font-medium text-muted-fg">
                  <span>Correo de la clienta (notificación)</span>
                  {isClientLocked && (
                    <Lock className="h-3 w-3 text-accent" aria-hidden="true" />
                  )}
                </label>
                <input
                  type="email"
                  readOnly={isClientLocked}
                  value={clientEmail}
                  onChange={(e) => {
                    if (!isClientLocked) setClientEmail(e.target.value);
                  }}
                  placeholder="clienta@correo.com"
                  className={`w-full rounded-xl border border-border px-3 py-2 text-sm focus:outline-none ${
                    isClientLocked
                      ? "bg-surface-muted/80 text-muted-fg cursor-not-allowed select-none"
                      : "bg-bg/50 text-fg focus:border-accent"
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Multi-Services with Quantities */}
          <div className="rounded-2xl border border-border bg-bg/30 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-fg">
                Servicios principales (editables)
              </p>
              <select
                value={bookingStatus}
                onChange={(e) =>
                  setBookingStatus(e.target.value as AppointmentStatus)
                }
                aria-label="Estado de la cita"
                className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-fg focus:border-accent focus:outline-none"
              >
                <option value="confirmed">Confirmada</option>
                <option value="pending">Pendiente</option>
                {isEditing && <option value="completed">Completada</option>}
                {isEditing && <option value="cancelled">Cancelada</option>}
              </select>
            </div>
            <div className="space-y-1.5">
              {mainServices.map((svc) => {
                const qty = mainQty[svc.id] ?? 0;
                return (
                  <div
                    key={svc.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-xs ${
                      qty > 0 ? "bg-accent/10" : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-fg truncate">{svc.name}</p>
                      <p className="text-[11px] text-muted-fg">
                        {formatDuration(svc.duration_minutes)} ·{" "}
                        {formatCurrency(
                          Number(svc.price),
                          settings.currency_code,
                          settings.currency_locale
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setMainQty((p) => ({
                            ...p,
                            [svc.id]: Math.max(0, (p[svc.id] ?? 0) - 1),
                          }))
                        }
                        disabled={qty === 0}
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface disabled:opacity-40 cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-4 text-center font-semibold">
                        {qty}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setMainQty((p) => ({
                            ...p,
                            [svc.id]: Math.min(10, (p[svc.id] ?? 0) + 1),
                          }))
                        }
                        className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-accent-fg cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Add-ons */}
          {addonServices.length > 0 && (
            <div className="rounded-2xl border border-border bg-bg/30 p-3 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-fg">
                Adicionales (opcional)
              </p>
              <div className="space-y-1.5">
                {addonServices.map((addon) => {
                  const qty = addonQty[addon.id] ?? 0;
                  return (
                    <div
                      key={addon.id}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-fg truncate">
                        {addon.name}{" "}
                        <span className="text-muted-fg">
                          (+{formatDuration(addon.duration_minutes)} ·{" "}
                          {formatCurrency(
                            Number(addon.price),
                            settings.currency_code,
                            settings.currency_locale
                          )}
                          )
                        </span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setAddonQty((p) => ({
                              ...p,
                              [addon.id]: Math.max(0, (p[addon.id] ?? 0) - 1),
                            }))
                          }
                          disabled={qty === 0}
                          className="flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface disabled:opacity-40 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-4 text-center font-semibold">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setAddonQty((p) => ({
                              ...p,
                              [addon.id]: Math.min(10, (p[addon.id] ?? 0) + 1),
                            }))
                          }
                          className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-accent-fg cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Date & Time Slot (NO min/max restriction for admin!) */}
          <div className="space-y-2">
            <label className="block text-xs font-medium text-muted-fg">
              Fecha (sin restricción de antelación · disponibilidad requerida:{" "}
              <strong>{formatDuration(totalDuration)}</strong>)
            </label>
            <div className="relative">
              <Calendar className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-fg" />
              <input
                type="date"
                required
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="w-full rounded-xl border border-border bg-bg/50 py-2 pl-9 pr-3 text-sm text-fg focus:border-accent focus:outline-none"
              />
            </div>

            {colombianHoliday && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
                <strong>Festivo en Colombia ({colombianHoliday.name})</strong>{" "}
                · Bloqueado para clientas, tú como administradora sí puedes
                agendar en esta fecha.
              </div>
            )}

            {selectedMainList.length === 0 ? (
              <p className="rounded-xl border border-border bg-bg/40 p-3 text-xs text-muted-fg">
                Selecciona al menos un servicio principal para ver horarios.
              </p>
            ) : loadingSlots ? (
              <div className="flex items-center gap-2 py-4 text-xs text-muted-fg">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Cargando bloques disponibles...
              </div>
            ) : availableSlots.length === 0 ? (
              <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
                No hay bloques continuos de {formatDuration(totalDuration)} el{" "}
                {formatDateSpanish(selectedDate)}.
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2 pt-1 sm:grid-cols-4">
                {availableSlots.map((slot) => {
                  const active = slot.startTime === selectedStartTime;
                  return (
                    <button
                      key={slot.startTime}
                      type="button"
                      onClick={() => setSelectedStartTime(slot.startTime)}
                      className={`rounded-xl border px-2 py-2 text-center text-xs font-semibold transition cursor-pointer ${
                        active
                          ? "border-accent bg-accent text-accent-fg"
                          : "border-border bg-bg/40 text-fg hover:border-accent"
                      }`}
                    >
                      {slot.startLabel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-fg">
              Notas (opcional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Notas internas o de diseño"
              className="w-full rounded-xl border border-border bg-bg/50 px-3 py-2 text-sm text-fg focus:border-accent focus:outline-none"
            />
          </div>

          {/* Optional client notification toggle when editing an existing appointment */}
          {isEditing && clientEmail.trim() && (
            <label className="flex items-center gap-2.5 rounded-xl border border-border bg-bg/40 px-3 py-2.5 text-xs text-fg cursor-pointer">
              <input
                type="checkbox"
                checked={notifyClientOnEdit}
                onChange={(e) => setNotifyClientOnEdit(e.target.checked)}
                className="rounded border-border accent-accent"
              />
              <Bell className="h-3.5 w-3.5 text-accent shrink-0" />
              <span>
                Notificar actualización a <strong>{clientEmail.trim()}</strong>{" "}
                (correo y alerta push)
              </span>
            </label>
          )}

          <div className="flex items-center justify-between rounded-2xl border border-accent/25 bg-accent/10 px-4 py-3 text-xs">
            <div className="space-y-0.5">
              <span className="inline-flex items-center gap-1.5 font-medium text-fg">
                <Clock className="h-3.5 w-3.5 text-accent" />
                Disponibilidad: {formatDuration(totalDuration)}
              </span>
              {preservedDiscount > 0 && (
                <p className="text-[11px] text-emerald-800">
                  Bono aplicado (-
                  {formatCurrency(
                    preservedDiscount,
                    settings.currency_code,
                    settings.currency_locale
                  )}
                  )
                </p>
              )}
            </div>
            <span className="font-display text-xl font-semibold text-accent">
              {formatCurrency(
                totalPrice,
                settings.currency_code,
                settings.currency_locale
              )}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border px-4 py-2.5 text-xs font-medium text-fg hover:bg-surface-muted cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={
                selectedMainList.length === 0 || !selectedStartTime || isPending
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-5 py-2.5 text-xs font-semibold text-accent-fg hover:opacity-90 disabled:opacity-45 cursor-pointer"
            >
              {isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {isEditing
                ? "Guardar cambios"
                : rescheduleFrom
                ? "Guardar nueva cita"
                : "Confirmar cita"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
