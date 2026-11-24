import { describe, expect, it } from "vitest";

import {
  bookingDays,
  dayLabel,
  groupSlots,
  mondayOf,
  weekdayHeader,
  weekTitle,
} from "../public-booking-days";

const BA = "America/Argentina/Buenos_Aires";
const z = (iso: string) => new Date(iso);

describe("bookingDays", () => {
  it("starts today, counts days and labels Hoy, Manana and short weekdays", () => {
    // Thursday 2026-11-05.
    const days = bookingDays("2026-11-05", 14);
    expect(days).toHaveLength(14);
    expect(days.slice(0, 4)).toEqual([
      { date: "2026-11-05", label: "Hoy", detail: "jue 5" },
      { date: "2026-11-06", label: "Mañana", detail: "vie 6" },
      { date: "2026-11-07", label: "sáb 7", detail: "sáb 7" },
      { date: "2026-11-08", label: "dom 8", detail: "dom 8" },
    ]);
    expect(days[13]?.date).toBe("2026-11-18");
  });

  it("crosses a month boundary", () => {
    const days = bookingDays("2026-11-29", 3);
    expect(days.map((d) => d.date)).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
    ]);
    expect(days[2]?.label).toBe("mar 1");
  });
});

describe("groupSlots", () => {
  it("splits morning (before 13:00) and afternoon in the account zone, skipping empty groups", () => {
    // Buenos Aires is UTC-3: 15:00Z = 12:00, 16:00Z = 13:00.
    const groups = groupSlots(
      [
        { startsAt: z("2026-11-09T12:00:00Z") },
        { startsAt: z("2026-11-09T15:30:00Z") },
        { startsAt: z("2026-11-09T16:00:00Z") },
        { startsAt: z("2026-11-09T19:00:00Z") },
      ],
      BA,
    );
    expect(groups.map((g) => [g.label, g.slots.map((s) => s.time)])).toEqual([
      ["Mañana", ["09:00", "12:30"]],
      ["Tarde", ["13:00", "16:00"]],
    ]);
    expect(groups[0]?.slots[0]?.startsAt).toEqual(z("2026-11-09T12:00:00Z"));
    expect(
      groupSlots([{ startsAt: z("2026-11-09T19:00:00Z") }], BA),
    ).toHaveLength(1);
    expect(groupSlots([], BA)).toEqual([]);
  });

  it("uses the account zone, not the browser's", () => {
    // 2026-11-09T04:00Z is 01:00 in Buenos Aires but 13:00 in Tokyo.
    const [group] = groupSlots([{ startsAt: z("2026-11-09T04:00:00Z") }], BA);
    expect(group?.label).toBe("Mañana");
    expect(group?.slots[0]?.time).toBe("01:00");
  });
});

describe("week helpers", () => {
  it("dayLabel says Hoy, Mañana or the short weekday", () => {
    expect(dayLabel("2026-11-05", "2026-11-05")).toBe("Hoy");
    expect(dayLabel("2026-11-05", "2026-11-06")).toBe("Mañana");
    expect(dayLabel("2026-11-05", "2026-11-12")).toBe("jue 12");
  });

  it("mondayOf returns the Monday of the date's week (Sunday belongs to the week before)", () => {
    expect(mondayOf("2026-11-09")).toBe("2026-11-09");
    expect(mondayOf("2026-11-12")).toBe("2026-11-09");
    expect(mondayOf("2026-11-15")).toBe("2026-11-09");
    expect(mondayOf("2026-12-01")).toBe("2026-11-30");
  });

  it("weekTitle names the month once, or both when the week crosses months", () => {
    expect(weekTitle("2026-12-14")).toBe("Semana del 14 al 20 de diciembre");
    expect(weekTitle("2026-11-30")).toBe(
      "Semana del 30 de noviembre al 6 de diciembre",
    );
    expect(weekTitle("2026-12-28")).toBe(
      "Semana del 28 de diciembre al 3 de enero",
    );
  });

  it("weekdayHeader gives the capitalized short weekday and the day", () => {
    expect(weekdayHeader("2026-11-09")).toEqual({ weekday: "Lun", day: 9 });
    expect(weekdayHeader("2026-11-15")).toEqual({ weekday: "Dom", day: 15 });
  });
});
