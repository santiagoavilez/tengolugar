import { TZDate } from "@date-fns/tz";
import { describe, expect, it } from "vitest";

import { buildDemoSeed, DEMO_SERVICES, DEMO_TIMEZONE } from "../demo-seed";

// Tuesday 2026-11-10 03:00 Argentina, Saturday 2026-11-14 18:00 Argentina.
const TUESDAY = new Date("2026-11-10T06:00:00Z");
const SATURDAY = new Date("2026-11-14T21:00:00Z");

const local = (d: Date) => new TZDate(d.getTime(), DEMO_TIMEZONE);
const minuteOfDay = (d: Date) =>
  local(d).getHours() * 60 + local(d).getMinutes();

describe.each([
  ["a weekday", TUESDAY],
  ["a Saturday", SATURDAY],
])("demo seed on %s", (_, now) => {
  const seed = buildDemoSeed(now);
  it("seeds locality for the public map", () => {
    expect(seed.account).toMatchObject({
      city: "General Roca",
      province: "Río Negro",
    });
  });
  const active = seed.bookings.filter((b) => b.status === "confirmed");

  it("never overlaps two active bookings (the database would reject it)", () => {
    const sorted = [...active].sort((a, b) => +a.startsAt - +b.startsAt);
    sorted.slice(1).forEach((next, i) => {
      expect(+(sorted[i]?.endsAt ?? 0)).toBeLessThanOrEqual(+next.startsAt);
    });
  });

  it("puts every appointment inside the barber's weekly hours", () => {
    for (const b of seed.bookings.filter((x) => x.kind === "appointment")) {
      const day = local(b.startsAt).getDay();
      const fits = seed.weekly.some(
        (w) =>
          w.dayOfWeek === day &&
          minuteOfDay(b.startsAt) >= w.startMinute &&
          minuteOfDay(b.endsAt) <= w.endMinute,
      );
      expect(fits, b.startsAt.toISOString()).toBe(true);
    }
  });

  it("marks the past as attended or no-show and leaves the future confirmed", () => {
    const today = local(now).setHours(0, 0, 0, 0);
    for (const b of seed.bookings.filter((x) => x.kind === "appointment")) {
      if (+b.startsAt < today) {
        expect(["completed", "no_show"]).toContain(b.status);
        expect(b.attendanceMarkedAt).not.toBeNull();
      } else {
        expect(b.status).toBe("confirmed");
        expect(b.attendanceMarkedAt).toBeNull();
      }
    }
    expect(seed.bookings.some((b) => b.status === "no_show")).toBe(true);
    expect(seed.bookings.some((b) => b.status === "completed")).toBe(true);
  });

  it("books today and blocks one slot today", () => {
    const sameDay = (d: Date) =>
      local(d).toDateString() === local(now).toDateString();
    expect(
      seed.bookings.some(
        (b) => b.kind === "appointment" && sameDay(b.startsAt),
      ),
    ).toBe(true);
    expect(
      seed.bookings.filter((b) => b.kind === "block" && sameDay(b.startsAt)),
    ).toHaveLength(1);
  });

  it("keeps the day off clear of bookings and every service index valid", () => {
    for (const e of seed.exceptions)
      for (const b of active)
        expect(+b.endsAt <= +e.startsAt || +b.startsAt >= +e.endsAt).toBe(true);
    for (const b of seed.bookings)
      if (b.kind === "appointment")
        expect(DEMO_SERVICES[b.serviceIndex ?? -1]).toBeDefined();
  });

  it("uses fake 11-555 phone numbers only", () => {
    const phones = [
      ...seed.bookings.map((b) => b.clientPhone),
      ...seed.waitlist.map((w) => w.clientPhone),
    ].filter(Boolean);
    for (const p of phones) expect(p).toMatch(/^5491155500\d{3}$/);
  });
});

describe("demo seed", () => {
  it("is the same for the same instant", () => {
    expect(buildDemoSeed(TUESDAY)).toEqual(buildDemoSeed(TUESDAY));
  });

  it("is the public page /demo of an individual barber", () => {
    const seed = buildDemoSeed(TUESDAY);
    expect(seed.professional.slug).toBe("demo");
    expect(seed.notifications).toHaveLength(3);
    expect(seed.waitlist).toHaveLength(2);
  });
});
