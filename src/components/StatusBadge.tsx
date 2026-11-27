import type { AppointmentStatus } from "@/lib/types";

const STATUS_STYLES: Record<
  AppointmentStatus,
  { label: string; className: string }
> = {
  pending: {
    label: "Pendiente",
    className: "border-amber-300 bg-amber-50 text-amber-900",
  },
  confirmed: {
    label: "Confirmada",
    className: "border-emerald-300 bg-emerald-50 text-emerald-900",
  },
  completed: {
    label: "Completada",
    className: "border-sky-300 bg-sky-50 text-sky-900",
  },
  cancelled: {
    label: "Cancelada",
    className: "border-rose-300 bg-rose-50 text-rose-900",
  },
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  const config = STATUS_STYLES[status] ?? STATUS_STYLES.pending;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${config.className}`}
    >
      {config.label}
    </span>
  );
}
