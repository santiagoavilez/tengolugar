import { describe, expect, it } from "vitest";

import { openStatus } from "../open-status";
import { baAt, BUENOS_AIRES, hm, MONDAY_DOW } from "./helpers";

const TUESDAY = "2026-11-10";
const shift = (dayOfWeek: number, from: string, to: string) => ({
  dayOfWeek,
  startMinute: hm(from),
  endMinute: hm(to),
});
const WEEKDAYS_9_TO_20 = [1, 2, 3, 4, 5].map((d) => shift(d, "09:00", "20:00"));

const status = (
  now: Date,
  weeklySchedule = WEEKDAYS_9_TO_20,
  exceptions: { startsAt: Date; endsAt: Date }[] = [],
) => openStatus({ now, timezone: BUENOS_AIRES, weeklySchedule, exceptions });

describe("openStatus", () => {
  it("is open inside a shift and closes at its end", () => {
    expect(status(baAt("11:00"))).toEqual({
      open: true,
      closesAt: baAt("20:00"),
    });
  });

  it("merges touching shifts into one closing time", () => {
    const split = [
      shift(MONDAY_DOW, "09:00", "13:00"),
      shift(MONDAY_DOW, "13:00", "20:00"),
    ];
    expect(status(baAt("11:00"), split)).toEqual({
      open: true,
      closesAt: baAt("20:00"),
    });
  });

  it("before opening, opens later today", () => {
    expect(status(baAt("07:30"))).toEqual({
      open: false,
      opensAt: baAt("09:00"),
    });
  });

  it("after closing, opens the next working day", () => {
    expect(status(baAt("21:00"))).toEqual({
      open: false,
      opensAt: baAt("09:00", TUESDAY),
    });
  });

  it("is closed during a break and reopens when it ends", () => {
    const lunch = { startsAt: baAt("13:00"), endsAt: baAt("14:00") };
    expect(status(baAt("13:30"), WEEKDAYS_9_TO_20, [lunch])).toEqual({
      open: false,
      opensAt: baAt("14:00"),
    });
    expect(status(baAt("11:00"), WEEKDAYS_9_TO_20, [lunch])).toEqual({
      open: true,
      closesAt: baAt("13:00"),
    });
  });

  it("skips a day off", () => {
    const dayOff = {
      startsAt: baAt("00:00"),
      endsAt: baAt("00:00", TUESDAY),
    };
    expect(status(baAt("08:00"), WEEKDAYS_9_TO_20, [dayOff])).toEqual({
      open: false,
      opensAt: baAt("09:00", TUESDAY),
    });
  });

  it("has no opening without hours or beyond seven days", () => {
    expect(status(baAt("11:00"), [])).toEqual({ open: false, opensAt: null });
    const vacation = {
      startsAt: baAt("00:00"),
      endsAt: baAt("00:00", "2026-11-30"),
    };
    expect(status(baAt("11:00"), WEEKDAYS_9_TO_20, [vacation])).toEqual({
      open: false,
      opensAt: null,
    });
  });
});
