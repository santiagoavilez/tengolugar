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

/** `count` consecutive local days starting at `today` ("YYYY-MM-DD"). */
export const bookingDays = (today: string, count: number): BookingDay[] =>
  Array.from({ length: count }, (_, i) => {
    const date = addDays(today, i);
    const detail = short(date);
    const label = i === 0 ? "Hoy" : i === 1 ? "Mañana" : detail;
    return { date, label, detail };
  });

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
