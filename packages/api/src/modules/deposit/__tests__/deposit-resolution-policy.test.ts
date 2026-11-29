import { expect, it } from "vitest";

import { canResolveDeposits } from "../deposit-policy";

it("lets the scoped individual professional handle deposits without an organization role", () => {
  expect(canResolveDeposits({ kind: "individual" })).toBe(true);
});

it("uses the owner-only capability for shops", () => {
  expect(canResolveDeposits({ kind: "shop", orgRole: "org:admin" })).toBe(true);
  expect(canResolveDeposits({ kind: "shop", orgRole: "org:member" })).toBe(
    false,
  );
  expect(canResolveDeposits({ kind: "shop", orgRole: null })).toBe(false);
});
