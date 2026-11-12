import type { WeeklyRow } from "./schedule-week";
import { addDays, timeOf, todayIn } from "./schedule-exceptions";
import { DAYS, weekFromRows } from "./schedule-week";

export type OpenStatus =
  { open: true; closesAt: Date } | { open: false; opensAt: Date | null };

/** "9:00", as a client reads a time (no leading zero). */
const clock = (time: string) => time.replace(/^0(\d)/, "$1");

const weekdayOf = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  const dow = new Date(Date.UTC(y ?? 0, (m ?? 1) - 1, d ?? 1)).getUTCDay();
  return DAYS.find((day) => day.dayOfWeek === dow)?.label.toLowerCase() ?? "";
};

/** "Abierto ahora · Cierra a las 20:00" / "Cerrado · Abre mañana 9:00", in the account zone. */
export const statusLabel = (
  status: OpenStatus,
  now: Date,
  timeZone: string,
): string => {
  if (status.open)
    return `Abierto ahora · Cierra a las ${clock(timeOf(status.closesAt, timeZone))}`;
  if (!status.opensAt) return "Cerrado";
  const today = todayIn(now, timeZone);
  const day = todayIn(status.opensAt, timeZone);
  const when =
    day === today
      ? "hoy"
      : day === addDays(today, 1)
        ? "mañana"
        : `el ${weekdayOf(day)}`;
  return `Cerrado · Abre ${when} ${clock(timeOf(status.opensAt, timeZone))}`;
};

/** The cheapest active service: "Desde $X" (a range, never an average). */
export const startingPrice = (services: { price: number }[]): number | null =>
  services.length ? Math.min(...services.map((s) => s.price)) : null;

/** Monday to Sunday, each day's shifts ("9:00–13:00, 14:00–20:00") or "Cerrado". */
export const weekHours = (rows: readonly WeeklyRow[]) => {
  const week = weekFromRows(rows);
  return DAYS.map(({ dayOfWeek, label }) => {
    const ranges = week[dayOfWeek] ?? [];
    return {
      day: label,
      hours: ranges.length
        ? ranges.map((r) => `${clock(r.start)}–${clock(r.end)}`).join(", ")
        : "Cerrado",
    };
  });
};
