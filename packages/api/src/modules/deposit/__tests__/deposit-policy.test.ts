import { describe, expect, it } from "vitest";

import { depositTerms } from "../deposit-policy";

describe("depositTerms", () => {
  const professional = {
    depositMode: "transfer" as const,
    depositAmount: 5000,
    transferAlias: "ana.unas",
  };

  it("asks for the professional's amount to the professional's alias", () => {
    expect(depositTerms({ professional, plan: "pro" })).toEqual({
      amount: 5000,
      alias: "ana.unas",
    });
  });

  it("asks for nothing while the professional has not opted in, even with terms", () => {
    expect(
      depositTerms({
        professional: { ...professional, depositMode: "off" },
        plan: "pro",
      }),
    ).toBeNull();
  });

  it.each(["basico", "free"] as const)(
    "asks for nothing on %s: deposits are a Pro feature, bookings confirm on their own",
    (plan) => {
      expect(depositTerms({ professional, plan })).toBeNull();
    },
  );

  it("asks for nothing without an amount or without an alias", () => {
    expect(
      depositTerms({
        professional: { ...professional, depositAmount: null },
        plan: "pro",
      }),
    ).toBeNull();
    expect(
      depositTerms({
        professional: { ...professional, depositAmount: 0 },
        plan: "pro",
      }),
    ).toBeNull();
    expect(
      depositTerms({
        professional: { ...professional, transferAlias: null },
        plan: "pro",
      }),
    ).toBeNull();
    expect(
      depositTerms({
        professional: { ...professional, transferAlias: "  " },
        plan: "pro",
      }),
    ).toBeNull();
  });
});
