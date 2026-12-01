import type { AppointmentAddon, Service, ServiceSortMode } from "./types";

export const SERVICE_SORT_OPTIONS: { value: ServiceSortMode; label: string }[] = [
  { value: "price_desc", label: "Mayor a menor precio" },
  { value: "price_asc", label: "Menor a mayor precio" },
  { value: "relevance", label: "Relevancia manual" },
];

export function sortServicesList(
  services: Service[],
  mode: ServiceSortMode = "price_desc"
): Service[] {
  const copy = [...services];
  if (mode === "price_asc") {
    return copy.sort(
      (a, b) =>
        Number(a.price) - Number(b.price) ||
        a.sort_order - b.sort_order ||
        a.name.localeCompare(b.name, "es")
    );
  }
  if (mode === "relevance") {
    return copy.sort(
      (a, b) =>
        a.sort_order - b.sort_order || a.name.localeCompare(b.name, "es")
    );
  }
  // Default: price_desc (mayor a menor valor)
  return copy.sort(
    (a, b) =>
      Number(b.price) - Number(a.price) ||
      a.sort_order - b.sort_order ||
      a.name.localeCompare(b.name, "es")
  );
}

/** Formats a clean summary title for one or multiple selected main services. */
export function formatMainServicesSummary(items: AppointmentAddon[]): string {
  if (items.length === 0) return "Servicio";
  return items
    .map((item) =>
      item.quantity > 1 ? `${item.name} × ${item.quantity}` : item.name
    )
    .join(" + ");
}
