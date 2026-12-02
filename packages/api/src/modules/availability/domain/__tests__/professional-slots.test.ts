import { describe, expect, it } from "vitest";

import { AvailabilityInputError } from "../errors";
import { computeProfessionalSlots } from "../professional-slots";
import { baAt, buildInput, hm, iso, MONDAY_DOW, nth } from "./helpers";

const starts = (input: Parameters<typeof computeProfessionalSlots>[0]) =>
  computeProfessionalSlots(input).map((s) => iso(s.startsAt));

const shift = (from: string, to: string) => ({
  dayOfWeek: MONDAY_DOW,
  startMinute: hm(from),
  endMinute: hm(to),
});

describe("computeProfessionalSlots - grid and shifts", () => {
  it("offers a full-day grid with exact UTC instants for Buenos Aires (UTC-3)", () => {
    const slots = computeProfessionalSlots(buildInput());
    expect(slots).toHaveLength(18);
    expect(iso(nth(slots, 0).startsAt)).toBe("2026-11-09T12:00:00.000Z");
    expect(iso(nth(slots, 0).endsAt)).toBe("2026-11-09T12:30:00.000Z");
    expect(iso(nth(slots, 17).endsAt)).toBe("2026-11-09T21:00:00.000Z");
  });

  it("aligns candidates to local midnight, not to the shift start", () => {
    const input = buildInput({ weeklySchedule: [shift("09:15", "10:30")] });
    expect(starts(input)).toEqual([iso(baAt("09:30")), iso(baAt("10:00"))]);
  });

  it("allows a slot to end exactly at the shift end", () => {
    const input = buildInput({ weeklySchedule: [shift("09:00", "10:00")] });
    expect(starts(input)).toEqual([iso(baAt("09:00")), iso(baAt("09:30"))]);
  });

  it("allows durations longer than the step as long as they fit", () => {
    const input = buildInput({
      durationMin: 45,
      weeklySchedule: [shift("09:00", "10:30")],
    });
    // 10:00 + 45 = 10:45 > 10:30, so it is dropped.
    expect(starts(input)).toEqual([iso(baAt("09:00")), iso(baAt("09:30"))]);
  });

  it("never spans the gap between split shifts", () => {
    const input = buildInput({
      durationMin: 60,
      weeklySchedule: [shift("09:00", "12:00"), shift("13:00", "14:00")],
    });
    expect(starts(input)).toEqual([
      iso(baAt("09:00")),
      iso(baAt("09:30")),
      iso(baAt("10:00")),
      iso(baAt("10:30")),
      iso(baAt("11:00")),
      iso(baAt("13:00")),
    ]);
  });

  it("returns an empty list when the weekday has no schedule", () => {
    const input = buildInput({
      weeklySchedule: [{ ...shift("09:00", "18:00"), dayOfWeek: 2 }],
    });
    expect(computeProfessionalSlots(input)).toEqual([]);
  });

  it("sorts slots even when shifts are given out of order", () => {
    const input = buildInput({
      weeklySchedule: [shift("15:00", "16:00"), shift("09:00", "10:00")],
    });
    expect(starts(input)).toEqual([
      iso(baAt("09:00")),
      iso(baAt("09:30")),
      iso(baAt("15:00")),
      iso(baAt("15:30")),
    ]);
  });
});

describe("computeProfessionalSlots - exceptions", () => {
  const shortDay = { weeklySchedule: [shift("09:00", "11:00")] };

  it("excludes slots overlapping an exception", () => {
    const input = buildInput({
      ...shortDay,
      exceptions: [{ startsAt: baAt("09:45"), endsAt: baAt("10:15") }],
    });
    expect(starts(input)).toEqual([iso(baAt("09:00")), iso(baAt("10:30"))]);
  });

  it("treats touching edges as non-overlapping", () => {
    const input = buildInput({
      ...shortDay,
      exceptions: [{ startsAt: baAt("09:30"), endsAt: baAt("10:00") }],
    });
    expect(starts(input)).toEqual([
      iso(baAt("09:00")),
      iso(baAt("10:00")),
      iso(baAt("10:30")),
    ]);
  });

  it("an exception covering the whole day removes every slot", () => {
    const input = buildInput({
      exceptions: [{ startsAt: baAt("00:00"), endsAt: baAt("23:59") }],
    });
    expect(computeProfessionalSlots(input)).toEqual([]);
  });
});

describe("computeProfessionalSlots - bookings", () => {
  const shortDay = { weeklySchedule: [shift("09:00", "10:30")] };
  const booking = (status: string, holdExpiresAt: Date | null = null) => ({
    startsAt: baAt("09:30"),
    endsAt: baAt("10:00"),
    status,
    holdExpiresAt,
  });

  it("a confirmed booking blocks its slot but not the adjacent ones", () => {
    const input = buildInput({ ...shortDay, bookings: [booking("confirmed")] });
    expect(starts(input)).toEqual([iso(baAt("09:00")), iso(baAt("10:00"))]);
  });

  it("a pending_deposit with a live hold blocks", () => {
    const input = buildInput({
      ...shortDay,
      now: baAt("08:00"),
      bookings: [booking("pending_deposit", baAt("08:10"))],
    });
    expect(starts(input)).toEqual([iso(baAt("09:00")), iso(baAt("10:00"))]);
  });

  it("a pending_deposit without a hold expiry blocks", () => {
    const input = buildInput({
      ...shortDay,
      bookings: [booking("pending_deposit", null)],
    });
    expect(starts(input)).toEqual([iso(baAt("09:00")), iso(baAt("10:00"))]);
  });

  it("a pending_deposit whose hold expired does not block", () => {
    const input = buildInput({
      ...shortDay,
      now: baAt("08:00"),
      bookings: [booking("pending_deposit", baAt("07:59"))],
    });
    expect(starts(input)).toHaveLength(3);
  });

  it("a hold expiring exactly now no longer blocks", () => {
    const input = buildInput({
      ...shortDay,
      now: baAt("08:00"),
      bookings: [booking("pending_deposit", baAt("08:00"))],
    });
    expect(starts(input)).toHaveLength(3);
  });

  it.each(["cancelled", "expired", "completed", "no_show"])(
    "%s does not block",
    (status) => {
      const input = buildInput({ ...shortDay, bookings: [booking(status)] });
      expect(starts(input)).toHaveLength(3);
    },
  );
});

describe("computeProfessionalSlots - minimum lead time", () => {
  const shortDay = { weeklySchedule: [shift("09:00", "11:00")] };

  it("excludes slots starting before now + lead", () => {
    const input = buildInput({
      ...shortDay,
      now: baAt("08:40"),
      minLeadMinutes: 30,
    });
    // threshold 09:10 -> 09:30 is the first allowed start.
    expect(starts(input)).toEqual([
      iso(baAt("09:30")),
      iso(baAt("10:00")),
      iso(baAt("10:30")),
    ]);
  });

  it("allows a slot starting exactly at now + lead", () => {
    const input = buildInput({
      ...shortDay,
      now: baAt("08:30"),
      minLeadMinutes: 30,
    });
    expect(starts(input)[0]).toBe(iso(baAt("09:00")));
  });

  it("returns nothing for a day entirely in the past", () => {
    const input = buildInput({ now: baAt("00:00", "2026-11-10") });
    expect(computeProfessionalSlots(input)).toEqual([]);
  });
});

describe("computeProfessionalSlots - DST (America/Santiago)", () => {
  const SANTIAGO = "America/Santiago";

  it("skips wall-clock slots that do not exist on spring-forward day", () => {
    // 2026-09-06 (Sunday): 00:00 jumps to 01:00 (-04 -> -03).
    const input = buildInput({
      date: "2026-09-06",
      timezone: SANTIAGO,
      now: new Date("2026-09-01T00:00:00Z"),
      weeklySchedule: [
        { dayOfWeek: 0, startMinute: hm("00:00"), endMinute: hm("03:00") },
      ],
    });
    expect(starts(input)).toEqual([
      "2026-09-06T04:00:00.000Z", // 01:00 -03
      "2026-09-06T04:30:00.000Z", // 01:30 -03
      "2026-09-06T05:00:00.000Z", // 02:00 -03
      "2026-09-06T05:30:00.000Z", // 02:30 -03
    ]);
  });

  it("offers a repeated hour once, without duplicates or crashes (fall-back day)", () => {
    // 2026-04-04 (Saturday): 24:00 falls back to 23:00 (-03 -> -04),
    // so 23:00-24:00 happens twice. Only the first occurrence is offered.
    const input = buildInput({
      date: "2026-04-04",
      timezone: SANTIAGO,
      slotStepMin: 60,
      durationMin: 60,
      now: new Date("2026-04-01T00:00:00Z"),
      weeklySchedule: [
        { dayOfWeek: 6, startMinute: hm("22:00"), endMinute: 1440 },
      ],
    });
    expect(starts(input)).toEqual([
      "2026-04-05T01:00:00.000Z", // 22:00 -03
      "2026-04-05T02:00:00.000Z", // 23:00 -03 (first occurrence)
    ]);
  });
});

describe("computeProfessionalSlots - invalid input", () => {
  it.each([
    ["bad date format", { date: "09/11/2026" }],
    ["impossible date", { date: "2026-02-31" }],
    ["zero step", { slotStepMin: 0 }],
    ["negative step", { slotStepMin: -30 }],
    ["zero duration", { durationMin: 0 }],
    ["negative duration", { durationMin: -5 }],
    ["unknown timezone", { timezone: "Mars/Olympus" }],
    ["negative lead", { minLeadMinutes: -1 }],
  ])("throws AvailabilityInputError for %s", (_label, override) => {
    expect(() => computeProfessionalSlots(buildInput(override))).toThrow(
      AvailabilityInputError,
    );
  });
});
