import { describe, expect, it } from "vitest";

import { getAccessState } from "../access-rules";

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
    ["10 days after", -10, "grace", -10],
    ["11 days after", -11, "expired", -11],
  ] as const)("%s → %s", (_, days, state, daysLeft) => {
    expect(
      getAccessState({ accessStatus: "trial", accessUntil: until(days) }, now),
    ).toEqual({ state, daysLeft });
  });

  it("is expired one millisecond after the 10 grace days", () => {
    const accessUntil = new Date(now.getTime() - 10 * DAY - 1);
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
