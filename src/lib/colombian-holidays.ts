/**
 * Exact Colombian Public Holidays calculator (Ley 51 de 1983 - "Ley Emiliani" + Semana Santa + Fixed).
 * Works dynamically for any Gregorian year with zero external dependencies.
 */

export interface ColombianHoliday {
  date: string; // YYYY-MM-DD
  name: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatUTCDate(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(
    d.getUTCDate()
  )}`;
}

function makeUTCDate(year: number, month1Based: number, day: number): Date {
  return new Date(Date.UTC(year, month1Based - 1, day));
}

function addDaysUTC(date: Date, days: number): Date {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

/**
 * Ley Emiliani: if the holiday does not fall on a Monday (UTC day 1),
 * move it to the following Monday.
 */
function nextMondayIfNotMonday(date: Date): Date {
  const dow = date.getUTCDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
  if (dow === 1) return date;
  const daysToAdd = dow === 0 ? 1 : 8 - dow;
  return addDaysUTC(date, daysToAdd);
}

/**
 * Anonymous Gregorian algorithm (Meeus/Jones/Butcher) for Easter Sunday.
 */
function getEasterSundayUTC(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31); // 3=March, 4=April
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return makeUTCDate(year, month, day);
}

const yearCache = new Map<number, Map<string, ColombianHoliday>>();

export function getColombianHolidaysForYear(year: number): ColombianHoliday[] {
  const map = getColombianHolidaysMap(year);
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function getColombianHolidaysMap(year: number): Map<string, ColombianHoliday> {
  const cached = yearCache.get(year);
  if (cached) return cached;

  const easter = getEasterSundayUTC(year);
  const list: ColombianHoliday[] = [
    // Fixed official holidays
    { date: formatUTCDate(makeUTCDate(year, 1, 1)), name: "Año Nuevo" },
    { date: formatUTCDate(makeUTCDate(year, 5, 1)), name: "Día del Trabajo" },
    {
      date: formatUTCDate(makeUTCDate(year, 7, 20)),
      name: "Día de la Independencia",
    },
    { date: formatUTCDate(makeUTCDate(year, 8, 7)), name: "Batalla de Boyacá" },
    {
      date: formatUTCDate(makeUTCDate(year, 12, 8)),
      name: "Inmaculada Concepción",
    },
    { date: formatUTCDate(makeUTCDate(year, 12, 25)), name: "Navidad" },

    // Ley Emiliani (moved to next Monday)
    {
      date: formatUTCDate(nextMondayIfNotMonday(makeUTCDate(year, 1, 6))),
      name: "Día de los Reyes Magos",
    },
    {
      date: formatUTCDate(nextMondayIfNotMonday(makeUTCDate(year, 3, 19))),
      name: "Día de San José",
    },
    {
      date: formatUTCDate(nextMondayIfNotMonday(makeUTCDate(year, 6, 29))),
      name: "San Pedro y San Pablo",
    },
    {
      date: formatUTCDate(nextMondayIfNotMonday(makeUTCDate(year, 8, 15))),
      name: "Asunción de la Virgen",
    },
    {
      date: formatUTCDate(nextMondayIfNotMonday(makeUTCDate(year, 10, 12))),
      name: "Día de la Diversidad Étnica y Cultural",
    },
    {
      date: formatUTCDate(nextMondayIfNotMonday(makeUTCDate(year, 11, 1))),
      name: "Día de Todos los Santos",
    },
    {
      date: formatUTCDate(nextMondayIfNotMonday(makeUTCDate(year, 11, 11))),
      name: "Independencia de Cartagena",
    },

    // Easter-dependent holidays
    { date: formatUTCDate(addDaysUTC(easter, -3)), name: "Jueves Santo" },
    { date: formatUTCDate(addDaysUTC(easter, -2)), name: "Viernes Santo" },
    {
      date: formatUTCDate(nextMondayIfNotMonday(addDaysUTC(easter, 39))),
      name: "Ascensión del Señor",
    },
    {
      date: formatUTCDate(nextMondayIfNotMonday(addDaysUTC(easter, 60))),
      name: "Corpus Christi",
    },
    {
      date: formatUTCDate(nextMondayIfNotMonday(addDaysUTC(easter, 68))),
      name: "Sagrado Corazón de Jesús",
    },
  ];

  const map = new Map<string, ColombianHoliday>();
  for (const h of list) {
    map.set(h.date, h);
  }
  yearCache.set(year, map);
  return map;
}

/**
 * Returns the Colombian public holiday for an ISO date (`YYYY-MM-DD`), or null if it is not a holiday.
 */
export function getColombianHoliday(isoDate: string): ColombianHoliday | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const year = Number(isoDate.slice(0, 4));
  if (!Number.isFinite(year) || year < 1900 || year > 2200) return null;
  return getColombianHolidaysMap(year).get(isoDate) ?? null;
}
