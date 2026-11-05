import { afterEach, describe, expect, it, vi } from "vitest";

import {
  addDays,
  buildException,
  formatException,
  todayIn,
  zonedInstant,
} from "../schedule-exceptions";

const BA = "America/Argentina/Buenos_Aires";
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("zonedInstant", () => {
  it("builds the instant of a wall-clock time in the account zone (UTC-3)", () => {
    expect(zonedInstant("2026-11-21", "00:00", BA).toISOString()).toBe(
      "2026-11-21T03:00:00.000Z",
    );
    expect(zonedInstant("2026-11-21", "13:30", BA).toISOString()).toBe(
      "2026-11-21T16:30:00.000Z",
    );
  });
  it("does not depend on the process/browser timezone", () => {
    for (const tz of ["Asia/Tokyo", "America/New_York", "UTC"]) {
      vi.stubEnv("TZ", tz);
      expect(zonedInstant("2026-11-21", "00:00", BA).toISOString()).toBe(
        "2026-11-21T03:00:00.000Z",
      );
    }
  });
  it("follows DST of the account zone (Santiago)", () => {
    expect(
      zonedInstant("2026-01-10", "12:00", "America/Santiago").toISOString(),
    ).toBe("2026-01-10T15:00:00.000Z");
    expect(
      zonedInstant("2026-07-10", "12:00", "America/Santiago").toISOString(),
    ).toBe("2026-07-10T16:00:00.000Z");
  });
});

describe("dates", () => {
  it("adds days across month and year ends", () => {
    expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("reads today in the account zone, not the browser's", () => {
    // 01:00 UTC on the 22nd is still the 21st in Buenos Aires.
    vi.stubEnv("TZ", "Asia/Tokyo");
    expect(todayIn(new Date("2026-11-22T01:00:00Z"), BA)).toBe("2026-11-21");
  });
});

describe("buildException", () => {
  it("day off covers the whole local day", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    expect(
      buildException(
        { kind: "day_off", date: "2026-11-21", note: " Trámite " },
        BA,
      ),
    ).toEqual({
      ok: true,
      value: {
        kind: "day_off",
        startsAt: new Date("2026-11-21T03:00:00.000Z"),
        endsAt: new Date("2026-11-22T03:00:00.000Z"),
        note: "Trámite",
      },
    });
  });
  it("vacation end date is inclusive", () => {
    const r = buildException(
      { kind: "vacation", date: "2026-01-10", endDate: "2026-01-17" },
      BA,
    );
    expect(r).toMatchObject({
      ok: true,
      value: {
        startsAt: new Date("2026-01-10T03:00:00.000Z"),
        endsAt: new Date("2026-01-18T03:00:00.000Z"),
      },
    });
  });
  it("vacation cannot end before it starts", () => {
    expect(
      buildException(
        { kind: "vacation", date: "2026-01-10", endDate: "2026-01-09" },
        BA,
      ),
    ).toEqual({
      ok: false,
      error: "La fecha de fin no puede ser anterior a la de inicio",
    });
  });
  it("break uses the given times on that date", () => {
    const r = buildException(
      {
        kind: "break",
        date: "2026-11-21",
        startTime: "13:00",
        endTime: "14:00",
      },
      BA,
    );
    expect(r).toMatchObject({
      ok: true,
      value: {
        startsAt: new Date("2026-11-21T16:00:00.000Z"),
        endsAt: new Date("2026-11-21T17:00:00.000Z"),
      },
    });
  });
  it("break needs an end after the start", () => {
    expect(
      buildException(
        {
          kind: "break",
          date: "2026-11-21",
          startTime: "14:00",
          endTime: "13:00",
        },
        BA,
      ),
    ).toEqual({
      ok: false,
      error: "La hora de fin tiene que ser posterior a la de inicio",
    });
  });
  it("requires a date", () => {
    expect(buildException({ kind: "day_off", date: "" }, BA)).toEqual({
      ok: false,
      error: "Elegí una fecha",
    });
  });
});

describe("formatException", () => {
  const now = new Date("2026-11-21T15:00:00Z"); // 12:00 in Buenos Aires
  const fmt = (kind: "day_off" | "vacation" | "break", s: string, e: string) =>
    formatException(
      { kind, startsAt: new Date(s), endsAt: new Date(e) },
      BA,
      now,
    );

  it("single day off", () => {
    expect(fmt("day_off", "2026-11-27T03:00:00Z", "2026-11-28T03:00:00Z")).toBe(
      "Día libre · viernes 27 de noviembre",
    );
  });
  it("vacation range in one month", () => {
    expect(
      fmt("vacation", "2027-01-10T03:00:00Z", "2027-01-18T03:00:00Z"),
    ).toBe("Vacaciones · 10 al 17 de enero");
  });
  it("vacation range across months", () => {
    expect(
      fmt("vacation", "2027-01-30T03:00:00Z", "2027-02-04T03:00:00Z"),
    ).toBe("Vacaciones · 30 de enero al 3 de febrero");
  });
  it("break today and on another day", () => {
    expect(fmt("break", "2026-11-21T16:00:00Z", "2026-11-21T17:00:00Z")).toBe(
      "Pausa · hoy 13:00–14:00",
    );
    expect(fmt("break", "2026-11-23T16:00:00Z", "2026-11-23T17:00:00Z")).toBe(
      "Pausa · lunes 23 de noviembre 13:00–14:00",
    );
  });
  it("formats in the account zone even if the browser is elsewhere", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    expect(fmt("day_off", "2026-11-27T03:00:00Z", "2026-11-28T03:00:00Z")).toBe(
      "Día libre · viernes 27 de noviembre",
    );
  });
});
