/**
 * Vitest setup file. `TEST_SHIFT_DAYS=N` runs the unit tests as if today were
 * N days ahead, so a test that mixes a fixed date with the real clock fails in
 * CI before the day it would break (see the root CLAUDE.md, "Dates in tests").
 *
 * The global `Date` becomes a Proxy of the real one: `new Date()`, `Date()`
 * and `Date.now()` are N days ahead and keep ticking; everything else is the
 * real `Date`, including `Date.prototype`. That matters: @date-fns/tz installs
 * its time-zone getters by walking the own methods of `Date.prototype`, so a
 * subclass (whose prototype has none) silently left `getHours()` on the
 * process zone, which only showed where that zone is not the account's (CI).
 *
 * Vitest's own clock tools cannot do this without fighting the tests:
 * `vi.useFakeTimers({ toFake: ["Date"] })` keeps its config, so a later bare
 * `vi.useFakeTimers()` fakes only `Date` and the test's timers never fire, and
 * after `vi.setSystemTime` Vitest refuses `vi.useFakeTimers` at all. With the
 * Proxy, a test that fakes timers starts from the shifted now, and
 * `vi.useRealTimers` puts the Proxy back.
 */

/** Installs the shift for `raw` days (unset or "0" = no shift); returns the undo. */
export const installTimeTravel = (raw: string | undefined): (() => void) => {
  const days = Number(raw ?? "0");
  if (!Number.isInteger(days))
    throw new Error(`TEST_SHIFT_DAYS must be a whole number, got "${raw}"`);
  if (days === 0) return () => undefined;

  const RealDate = Date;
  const offset = days * 86_400_000;
  const now = () => RealDate.now() + offset;

  globalThis.Date = new Proxy(RealDate, {
    // `new Date()` and subclasses (`super()` with no arguments) start from the
    // shifted now; explicit values are left alone.
    construct: (target, args: unknown[], newTarget: NewableFunction) =>
      Reflect.construct(
        target,
        args.length ? args : [now()],
        newTarget,
      ) as Date,
    // `Date()` without `new` is the shifted now as text.
    apply: () => new RealDate(now()).toString(),
    get: (target, key, receiver) =>
      key === "now" ? now : (Reflect.get(target, key, receiver) as unknown),
  });

  return () => {
    globalThis.Date = RealDate;
  };
};

installTimeTravel(process.env.TEST_SHIFT_DAYS);
