import { afterEach, describe, expect, it, vi } from "vitest";

import { installTimeTravel } from "../time-travel";

const DAY = 86_400_000;
const RealDate = Date;

describe("installTimeTravel (TEST_SHIFT_DAYS)", () => {
  let uninstall: () => void = () => undefined;
  afterEach(() => {
    uninstall();
    uninstall = () => undefined;
    vi.useRealTimers();
  });

  it("does nothing for 0 or an unset value", () => {
    uninstall = installTimeTravel(undefined);
    expect(Date).toBe(RealDate);
    uninstall = installTimeTravel("0");
    expect(Date).toBe(RealDate);
  });

  it("refuses a value that is not a whole number", () => {
    expect(() => installTimeTravel("1.5")).toThrow(
      'TEST_SHIFT_DAYS must be a whole number, got "1.5"',
    );
    expect(() => installTimeTravel("tomorrow")).toThrow();
    expect(Date).toBe(RealDate);
  });

  it("moves now N days ahead and keeps ticking", async () => {
    uninstall = installTimeTravel("3");

    const shifted = Date.now() - RealDate.now();
    expect(Math.abs(shifted - 3 * DAY)).toBeLessThan(1000);
    expect(Math.abs(new Date().getTime() - Date.now())).toBeLessThan(1000);
    const before = Date.now();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(Date.now()).toBeGreaterThan(before);
  });

  it("leaves explicit dates and the static helpers alone", () => {
    uninstall = installTimeTravel("3");

    expect(new Date(0).getTime()).toBe(0);
    expect(new Date("2030-01-01T00:00:00Z").toISOString()).toBe(
      "2030-01-01T00:00:00.000Z",
    );
    expect(new Date(2030, 0, 1).getFullYear()).toBe(2030);
    expect(Date.UTC(2030, 0, 1)).toBe(RealDate.UTC(2030, 0, 1));
    expect(Date.parse("2030-01-01T00:00:00Z")).toBe(
      RealDate.parse("2030-01-01T00:00:00Z"),
    );
    expect(new Date()).toBeInstanceOf(RealDate);
  });

  it("supports Date() without new, returning the shifted now as text", () => {
    uninstall = installTimeTravel("400");

    // eslint-disable-next-line @typescript-eslint/no-unsafe-call -- Date() as a function is what libraries do
    const text = (Date as unknown as () => string)();
    expect(new RealDate(text).getFullYear()).toBe(
      new RealDate(RealDate.now() + 400 * DAY).getFullYear(),
    );
  });

  it("keeps the real Date.prototype, which libraries patch method by method", () => {
    uninstall = installTimeTravel("3");

    // @date-fns/tz walks the OWN methods of Date.prototype to install its
    // time-zone getters; a prototype with none left getHours() on the process
    // zone, which only failed where that zone is not the account's (CI, UTC).
    expect(Date.prototype).toBe(RealDate.prototype);
    expect(Object.getOwnPropertyNames(Date.prototype)).toContain("getHours");
  });

  it("keeps subclasses working (date-fns TZDate extends Date)", () => {
    uninstall = installTimeTravel("3");
    class Sub extends Date {
      label() {
        return "sub";
      }
    }

    const sub = new Sub(0);
    expect(sub.label()).toBe("sub");
    expect(sub.getTime()).toBe(0);
    expect(new Sub().getTime() - RealDate.now()).toBeGreaterThan(2 * DAY);
  });

  it("is back after a test fakes and then restores its own timers", () => {
    uninstall = installTimeTravel("3");

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2030-01-01T00:00:00Z"));
    expect(Date.now()).toBe(Date.UTC(2030, 0, 1));
    vi.useRealTimers();

    expect(Date.now() - RealDate.now()).toBeGreaterThan(2 * DAY);
  });

  it("a fake clock started by a test begins at the shifted now", () => {
    uninstall = installTimeTravel("3");

    vi.useFakeTimers();

    expect(Date.now() - RealDate.now()).toBeGreaterThan(2 * DAY);
  });
});
