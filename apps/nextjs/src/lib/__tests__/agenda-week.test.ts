import { describe, expect, it } from "vitest";

import {
  freeGaps,
  gapStartAt,
  nextStepAt,
  occupancyPct,
  weekDays,
  weekTitle,
} from "../agenda-week";

// Buenos Aires is UTC-3 all year: 10:00 local = 13:00Z.
const at = (hhmm: string) => new Date(`2026-11-10T${hhmm}:00Z`);
const span = (from: string, to: string) => ({
  startsAt: at(from),
  endsAt: at(to),
});

describe("weekDays", () => {
  it("returns Monday to Sunday of the week that holds the date", () => {
    // 2026-11-12 is a Thursday.
    expect(weekDays("2026-11-12")).toEqual([
      "2026-11-09",
      "2026-11-10",
      "2026-11-11",
      "2026-11-12",
      "2026-11-13",
      "2026-11-14",
      "2026-11-15",
    ]);
  });

  it("keeps a Sunday in the week that started the Monday before", () => {
    expect(weekDays("2026-11-15")[0]).toBe("2026-11-09");
  });

  it("crosses month boundaries", () => {
    expect(weekDays("2026-12-02")).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
  });
});

describe("weekTitle", () => {
  it("names both ends of the week", () => {
    expect(weekTitle(weekDays("2026-11-12"))).toBe("9 – 15 de noviembre");
  });

  it("names both months when the week crosses one", () => {
    expect(weekTitle(weekDays("2026-12-02"))).toBe(
      "30 de noviembre – 6 de diciembre",
    );
  });
});

describe("occupancyPct", () => {
  const open = [span("13:00", "17:00")]; // 4 h

  it("is busy minutes over open minutes, rounded", () => {
    expect(occupancyPct(open, [span("13:00", "14:00")])).toBe(25);
  });

  it("counts appointments and blocks alike, and overlaps once", () => {
    expect(
      occupancyPct(open, [span("13:00", "14:00"), span("13:30", "15:00")]),
    ).toBe(50);
  });

  it("ignores busy time outside working hours", () => {
    expect(
      occupancyPct(open, [span("11:00", "13:30"), span("16:30", "19:00")]),
    ).toBe(25);
  });

  it("adds every open range of a split shift", () => {
    expect(
      occupancyPct(
        [span("13:00", "15:00"), span("19:00", "21:00")],
        [span("19:00", "21:00")],
      ),
    ).toBe(50);
  });

  it("is null on a day with no working hours", () => {
    expect(occupancyPct([], [span("13:00", "14:00")])).toBeNull();
  });
});

describe("freeGaps", () => {
  const open = [span("13:00", "17:00")];
  const before = at("00:00");

  it("is the open time minus busy time", () => {
    expect(freeGaps(open, [span("14:00", "15:00")], before, 30)).toEqual([
      span("13:00", "14:00"),
      span("15:00", "17:00"),
    ]);
  });

  it("leaves out gaps shorter than the shortest service", () => {
    expect(
      freeGaps(
        open,
        [span("13:20", "15:00"), span("15:45", "17:00")],
        before,
        30,
      ),
    ).toEqual([span("15:00", "15:45")]);
  });

  it("starts no earlier than the given instant", () => {
    expect(freeGaps(open, [], at("15:00"), 30)).toEqual([
      span("15:00", "17:00"),
    ]);
  });

  it("is empty once the day is over", () => {
    expect(freeGaps(open, [], at("18:00"), 30)).toEqual([]);
  });

  it("splits overlapping busy spans only once", () => {
    expect(
      freeGaps(
        open,
        [span("14:30", "15:30"), span("14:00", "15:00")],
        before,
        30,
      ),
    ).toEqual([span("13:00", "14:00"), span("15:30", "17:00")]);
  });
});

describe("gapStartAt", () => {
  const gap = span("15:00", "17:00");
  const dayStart = at("03:00"); // local midnight

  it("rounds the tapped minute down to the step", () => {
    // 15:50Z = 12:50 local -> minute 770 -> 750 (12:30 local) = 15:30Z.
    expect(gapStartAt(gap, dayStart, 770, 30)).toEqual(at("15:30"));
  });

  it("never starts before the gap", () => {
    expect(gapStartAt(gap, dayStart, 0, 30)).toEqual(at("15:00"));
  });

  it("never starts at or after the gap's end", () => {
    expect(gapStartAt(gap, dayStart, 2000, 30)).toEqual(at("16:30"));
  });
});

describe("nextStepAt", () => {
  const dayStart = at("03:00"); // local midnight

  it("rounds up to the next step counted from local midnight", () => {
    // 12:10Z = 09:10 local; 40-min steps from midnight fall on 09:20 local = 12:20Z.
    // Counted from the Unix epoch they would fall on 12:40Z (UTC-3 is not a multiple of 40).
    expect(nextStepAt(at("12:10"), dayStart, 40)).toEqual(at("12:20"));
  });

  it("keeps an instant already on a step", () => {
    expect(nextStepAt(at("12:20"), dayStart, 40)).toEqual(at("12:20"));
  });
});
