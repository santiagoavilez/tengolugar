/**
 * Vitest setup file. `TEST_SHIFT_DAYS=N` runs the unit tests as if today were
 * N days ahead, so a test that mixes a fixed date with the real clock fails in
 * CI before the day it would break (see the root CLAUDE.md, "Dates in tests").
 *
 * It swaps the global `Date` for one whose "now" is N days ahead and keeps
 * ticking. Vitest's own clock tools cannot do this without fighting the tests:
 * `vi.useFakeTimers({ toFake: ["Date"] })` keeps its config, so a later bare
 * `vi.useFakeTimers()` in a test fakes only `Date` and its timers never fire,
 * and after `vi.setSystemTime` Vitest refuses `vi.useFakeTimers` at all. With
 * the swap, a test that fakes timers starts from the shifted now, and
 * `vi.useRealTimers` puts the shifted `Date` back.
 */

/** Installs the shift for `raw` days (unset or "0" = no shift); returns the undo. */
export const installTimeTravel = (raw: string | undefined): (() => void) => {
  const days = Number(raw ?? "0");
  if (!Number.isInteger(days))
    throw new Error(`TEST_SHIFT_DAYS must be a whole number, got "${raw}"`);
  if (days === 0) return () => undefined;

  const RealDate = Date;
  const offset = days * 86_400_000;

  class ShiftedDate extends RealDate {
    constructor(...args: [] | ConstructorParameters<DateConstructor>) {
      if (args.length === 0) super(RealDate.now() + offset);
      else super(...args);
    }

    static override now() {
      return RealDate.now() + offset;
    }
  }

  // A class cannot be called without `new`; `Date()` must still give the
  // shifted now as text, as libraries expect.
  const shifted = new Proxy(ShiftedDate, {
    apply: () => new RealDate(RealDate.now() + offset).toString(),
  }) as DateConstructor;

  globalThis.Date = shifted;
  return () => {
    globalThis.Date = RealDate;
  };
};

installTimeTravel(process.env.TEST_SHIFT_DAYS);
