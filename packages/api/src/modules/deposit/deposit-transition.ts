import type { Booking } from "@acme/db";

type BookingStatus = (typeof Booking.$inferSelect)["status"];
type DepositState = Exclude<BookingStatus, "completed"> | "proof_uploaded";
type DepositAction =
  | "upload"
  | "expire"
  | "accept_late_proof"
  | "record_unrevived_proof"
  | "approve"
  | "pay_at_venue"
  | "reject"
  | "no_show"
  | "cancel";

const transitions: Record<
  DepositState,
  Partial<Record<DepositAction, DepositState>>
> = {
  pending_deposit: {
    upload: "proof_uploaded",
    expire: "expired",
    cancel: "cancelled",
  },
  proof_uploaded: {
    upload: "proof_uploaded",
    approve: "confirmed",
    pay_at_venue: "confirmed",
    reject: "cancelled",
    no_show: "no_show",
    cancel: "cancelled",
  },
  confirmed: { no_show: "no_show", cancel: "cancelled" },
  expired: {
    accept_late_proof: "proof_uploaded",
    record_unrevived_proof: "expired",
  },
  cancelled: {},
  no_show: {},
};

export const depositState = ({
  status,
  depositProofUploadedAt,
}: Pick<
  typeof Booking.$inferSelect,
  "status" | "depositProofUploadedAt"
>): DepositState | null => {
  if (status === "completed") return null;
  if (status === "pending_deposit" && depositProofUploadedAt)
    return "proof_uploaded";
  return status;
};

export const transitionDeposit = (
  state: DepositState | null,
  action: DepositAction,
): DepositState | null => (state ? (transitions[state][action] ?? null) : null);

// Lazy expiry releases the slot even if the cron has not persisted the status.
export const lateDepositState = (
  booking: Pick<
    typeof Booking.$inferSelect,
    "status" | "depositProofUploadedAt" | "holdExpiresAt"
  >,
  at: Date,
) => {
  if (booking.depositProofUploadedAt) return null;
  const state = depositState(booking);
  if (state === "expired") return state;
  return state === "pending_deposit" &&
    booking.holdExpiresAt &&
    booking.holdExpiresAt <= at
    ? transitionDeposit(state, "expire")
    : null;
};
