import type { Service, ServiceSortMode } from "./types";

export const SERVICE_SORT_OPTIONS: { value: ServiceSortMode; label: string }[] = [
  { value: "relevance", label: "Relevancia" },
  { value: "price_desc", label: "Mayor a menor precio" },
  { value: "price_asc", label: "Menor a mayor precio" },
];

export function sortServicesList(
  services: Service[],
  mode: ServiceSortMode
): Service[] {
  const copy = [...services];
  if (mode === "price_desc") {
    return copy.sort(
      (a, b) =>
        Number(b.price) - Number(a.price) ||
        a.sort_order - b.sort_order ||
        a.name.localeCompare(b.name, "es")
    );
  }
  if (mode === "price_asc") {
    return copy.sort(
      (a, b) =>
        Number(a.price) - Number(b.price) ||
        a.sort_order - b.sort_order ||
        a.name.localeCompare(b.name, "es")
    );
  }
  return copy.sort(
    (a, b) =>
      a.sort_order - b.sort_order || a.name.localeCompare(b.name, "es")
  );
}
