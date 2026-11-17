import { describe, expect, it } from "vitest";

import { extendAccessUntil, getAccessState } from "../access-rules";

const DAY = 86_400_000;
const now = new Date("2026-03-10T12:00:00Z");
const until = (days: number) => new Date(now.getTime() + days * DAY);

describe("getAccessState", () => {
  it.each([
    ["6 days left", 6, "ok", 6],
    ["5 days left", 5, "expiring", 5],
    ["day 0", 0, "expiring", 0],
    ["1 day after", -1, "grace", -1],
    ["3 days after", -3, "grace", -3],
    ["4 days after", -4, "expired", -4],
  ] as const)("%s → %s", (_, days, state, daysLeft) => {
    expect(
      getAccessState({ accessStatus: "trial", accessUntil: until(days) }, now),
    ).toEqual({ state, daysLeft });
  });

  it("is expired one millisecond after the 3 grace days", () => {
    const accessUntil = new Date(now.getTime() - 3 * DAY - 1);
    expect(
      getAccessState({ accessStatus: "active", accessUntil }, now).state,
    ).toBe("expired");
  });

  it("is always expired when suspended, even with days left", () => {
    expect(
      getAccessState({ accessStatus: "suspended", accessUntil: until(20) }, now)
        .state,
    ).toBe("expired");
  });
});

describe("extendAccessUntil", () => {
  it("adds 30 days to a date still in the future", () => {
    expect(extendAccessUntil(until(4), now)).toEqual(until(34));
  });

  it("adds 30 days from now when the date already passed", () => {
    expect(extendAccessUntil(until(-10), now)).toEqual(until(30));
  });
});
