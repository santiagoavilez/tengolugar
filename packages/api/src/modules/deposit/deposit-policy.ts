import type { Plan } from "@acme/db/access-rules";
import { PLAN_LIMITS } from "@acme/db/access-rules";

import { hasCapability } from "../../auth/capabilities";

/**
 * Deposit policy: the ONE place that decides whether a booking asks for a
 * deposit and where the money goes. Change the rules here, never in a
 * procedure or a component (odd/tasks/deposit.md S2).
 *
 * Today every account takes the terms from the booked professional: an
 * individual professional opts in, then sets and collects their own deposit (S1). A shop's
 * business-wide alias (S3) becomes one more branch here when shops ship (T6).
 */
export interface DepositTermsInput {
  professional: {
    depositMode: "off" | "transfer";
    depositAmount: number | null;
    transferAlias: string | null;
  };
  /** The account's plan now (`planOf`): deposits are a Pro feature. */
  plan: Plan;
}

export interface DepositTerms {
  amount: number;
  alias: string;
}

export const depositTerms = ({
  professional,
  plan,
}: DepositTermsInput): DepositTerms | null => {
  // Outside Pro (a downgrade included) new bookings confirm on their own; settings are kept.
  if (!PLAN_LIMITS[plan].deposits) return null;
  // Opt-in (Ajustes → Seña): without it every booking confirms on its own.
  if (professional.depositMode !== "transfer") return null;
  const amount = professional.depositAmount ?? 0;
  const alias = professional.transferAlias?.trim() ?? "";
  if (amount <= 0 || !alias) return null;
  return { amount, alias };
};

export type DepositAccess =
  { kind: "individual" } | { kind: "shop"; orgRole: string | null | undefined };

// The individual is already scoped to their own account. Per-business overrides are T6.
export const canResolveDeposits = (access: DepositAccess) =>
  access.kind === "individual" ||
  hasCapability(access.orgRole, "resolve_deposits");
