import { describe, expect, it } from "vitest";

import { getAccessState, isAccessBlocked, planOf } from "../access-rules";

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
    ["11 days after", -11, "free", -11],
  ] as const)("paid access, %s → %s", (_, days, state, daysLeft) => {
    expect(
      getAccessState({ accessStatus: "active", accessUntil: until(days) }, now),
    ).toEqual({ state, daysLeft });
  });

  it("falls to free one millisecond after the 10 grace days", () => {
    const accessUntil = new Date(now.getTime() - 10 * DAY - 1);
    expect(
      getAccessState({ accessStatus: "active", accessUntil }, now).state,
    ).toBe("free");
  });

  it("gives a trial no grace: it is free as soon as it ends", () => {
    const accessUntil = new Date(now.getTime() - 1);
    expect(getAccessState({ accessStatus: "trial", accessUntil }, now)).toEqual(
      { state: "free", daysLeft: 0 },
    );
  });

  it("is always expired when suspended, even with days left", () => {
    expect(
      getAccessState({ accessStatus: "suspended", accessUntil: until(20) }, now)
        .state,
    ).toBe("expired");
  });
});

describe("isAccessBlocked", () => {
  it("blocks only a suspended account, never a lapsed one", () => {
    const lapsed = { accessStatus: "trial", accessUntil: until(-40) } as const;
    const suspended = {
      accessStatus: "suspended",
      accessUntil: until(20),
    } as const;
    expect(isAccessBlocked(lapsed, now)).toBe(false);
    expect(isAccessBlocked(suspended, now)).toBe(true);
  });
});

describe("planOf", () => {
  it("gives a running trial Pro whatever plan is stored", () => {
    expect(
      planOf(
        { accessStatus: "trial", accessUntil: until(3), plan: "basico" },
        now,
      ),
    ).toBe("pro");
  });

  it("gives paid access its stored plan, through the grace days", () => {
    expect(
      planOf(
        { accessStatus: "active", accessUntil: until(-10), plan: "basico" },
        now,
      ),
    ).toBe("basico");
  });

  it.each([
    ["an ended trial", "trial", -1],
    ["paid access past grace", "active", -11],
    ["a suspended account", "suspended", 20],
  ] as const)("gives %s Free", (_, accessStatus, days) => {
    expect(
      planOf({ accessStatus, accessUntil: until(days), plan: "pro" }, now),
    ).toBe("free");
  });
});
