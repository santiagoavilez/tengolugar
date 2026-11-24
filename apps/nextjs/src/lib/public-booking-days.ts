import { addDays, timeOf } from "./schedule-exceptions";

// Everything a client picks is a wall-clock day or time of the BARBER's zone.

const WEEKDAYS_SHORT = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];

export interface BookingDay {
  date: string;
  /** "Hoy", "Mañana" or "jue 7". */
  label: string;
  /** Always "jue 7": the chip's second line. */
  detail: string;
}

const short = (date: string) => {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  const weekday = WEEKDAYS_SHORT[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday} ${d}`;
};

/** "Hoy", "Mañana" or "jue 12", relative to `today`. */
export const dayLabel = (today: string, date: string) =>
  date === today ? "Hoy" : date === addDays(today, 1) ? "Mañana" : short(date);

/** `count` consecutive local days starting at `today` ("YYYY-MM-DD"). */
export const bookingDays = (today: string, count: number): BookingDay[] =>
  Array.from({ length: count }, (_, i) => {
    const date = addDays(today, i);
    return { date, label: dayLabel(today, date), detail: short(date) };
  });

/** Days ahead a client can book; the API enforces the same horizon. */
export const BOOKING_HORIZON_DAYS = 60;

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
const parts = (date: string) => {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  return { m, d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
};

/** The Monday of the week holding `date` (weeks run Monday to Sunday). */
export const mondayOf = (date: string) =>
  addDays(date, -((parts(date).weekday + 6) % 7));

/** "Semana del 14 al 20 de diciembre", both months when the week crosses one. */
export const weekTitle = (weekStart: string) => {
  const start = parts(weekStart);
  const end = parts(addDays(weekStart, 6));
  const from =
    start.m === end.m ? `${start.d}` : `${start.d} de ${MONTHS[start.m - 1]}`;
  return `Semana del ${from} al ${end.d} de ${MONTHS[end.m - 1]}`;
};

/** Column header of the week grid: "Lun" and 14. */
export const weekdayHeader = (date: string) => {
  const { d, weekday } = parts(date);
  const name = WEEKDAYS_SHORT[weekday] ?? "";
  return { weekday: name.charAt(0).toUpperCase() + name.slice(1), day: d };
};

export interface SlotGroup {
  label: "Mañana" | "Tarde";
  slots: { startsAt: Date; time: string }[];
}

/** Morning is before 13:00 on the wall clock of `timeZone`; empty groups are dropped. */
export const groupSlots = (
  slots: { startsAt: Date }[],
  timeZone: string,
): SlotGroup[] => {
  const groups: SlotGroup[] = [
    { label: "Mañana", slots: [] },
    { label: "Tarde", slots: [] },
  ];
  for (const { startsAt } of slots) {
    const time = timeOf(startsAt, timeZone);
    groups[Number(time.slice(0, 2)) < 13 ? 0 : 1]?.slots.push({
      startsAt,
      time,
    });
  }
  return groups.filter((g) => g.slots.length > 0);
};
