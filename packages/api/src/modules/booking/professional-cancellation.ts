import type { WaitlistHooks } from "../waitlist/waitlist.service";

interface SlotOwner {
  accountId: string;
  professionalId: string;
}

export type ProfessionalCancellationHook = (
  owner: SlotOwner,
  booking: { kind: "appointment" | "block"; startsAt: Date },
) => Promise<void>;

/** The after-commit hook shared by all professional cancellations. */
export const createProfessionalCancellationHook =
  (
    waitlist: Pick<WaitlistHooks, "onSlotFreed">,
  ): ProfessionalCancellationHook =>
  async (owner, booking) => {
    if (booking.kind === "appointment")
      await waitlist.onSlotFreed({ ...owner, startsAt: booking.startsAt });
  };
