import type { AppointmentStatus } from "@/lib/types";

const STATUS_STYLES: Record<
  AppointmentStatus,
  { label: string; className: string }
> = {
  pending: {
    label: "Pendiente",
    className: "border-amber-400 bg-amber-100 text-amber-950 font-semibold",
  },
  confirmed: {
    label: "Confirmada",
    className: "border-emerald-700 bg-emerald-600 text-white font-semibold shadow-2xs",
  },
  completed: {
    label: "Completada",
    className: "border-blue-800 bg-blue-700 text-white font-semibold shadow-2xs",
  },
  cancelled: {
    label: "Cancelada",
    className: "border-rose-400 bg-rose-100 text-rose-900 font-semibold",
  },
};

export function StatusBadge({ status }: { status: AppointmentStatus }) {
  const config = STATUS_STYLES[status] ?? STATUS_STYLES.pending;
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs ${config.className}`}
    >
      {config.label}
    </span>
  );
}
