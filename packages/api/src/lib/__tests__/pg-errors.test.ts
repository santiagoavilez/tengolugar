import { describe, expect, it } from "vitest";

import { exclusionViolation, uniqueViolation } from "../pg-errors";

describe("pg-errors", () => {
  it("exclusionViolation recognises 23P01, also nested under cause", () => {
    expect(
      exclusionViolation({ code: "23P01", constraint: "booking_no_overlap" }),
    ).toEqual({ constraint: "booking_no_overlap" });
    expect(exclusionViolation({ cause: { code: "23P01" } })).toEqual({
      constraint: undefined,
    });
  });

  it("exclusionViolation ignores other errors", () => {
    expect(exclusionViolation({ code: "23505" })).toBeNull();
    expect(exclusionViolation(new Error("boom"))).toBeNull();
    expect(exclusionViolation(null)).toBeNull();
  });

  it("uniqueViolation still only matches 23505", () => {
    expect(uniqueViolation({ code: "23505", constraint: "x" })).toEqual({
      constraint: "x",
    });
    expect(uniqueViolation({ code: "23P01" })).toBeNull();
  });
});
