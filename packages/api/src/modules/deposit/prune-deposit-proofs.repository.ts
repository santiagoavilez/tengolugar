import type { db as Db } from "@acme/db";
import {
  and,
  asc,
  Booking,
  eq,
  inArray,
  isNotNull,
  lt,
  ne,
  or,
  sql,
} from "@acme/db";

export const createDepositProofPruneRepository = (db: typeof Db) => {
  // This server-only retention job spans tenants: proof age is not account-specific.
  const findExpiredProofs = (cutoff: Date, limit: number) =>
    db
      .select({
        accountId: Booking.accountId,
        publicId: sql<string>`${Booking.depositProofPublicId}`,
      })
      .from(Booking)
      .where(
        and(
          isNotNull(Booking.depositProofPublicId),
          lt(Booking.depositProofUploadedAt, cutoff),
          // An unresolved receipt is kept: without it the booking leaves the
          // queue while it keeps holding the slot.
          ne(Booking.status, "pending_deposit"),
          or(
            ne(Booking.status, "expired"),
            eq(Booking.lateProof, false),
            isNotNull(Booking.lateResolvedAt),
          ),
        ),
      )
      .orderBy(asc(Booking.depositProofUploadedAt), asc(Booking.id))
      .limit(limit);

  // Rescheduling moves a proof to another booking; verify references by public ID
  // across ALL accounts, not by the original booking path embedded in the asset.
  const findReferencedProofs = async (publicIds: string[]) => {
    const rows = await db
      .selectDistinct({
        publicId: sql<string>`${Booking.depositProofPublicId}`,
      })
      .from(Booking)
      .where(inArray(Booking.depositProofPublicId, publicIds));
    return rows.map((row) => row.publicId);
  };

  const clearGoneProofs = async (accountId: string, publicIds: string[]) => {
    const rows = await db
      .update(Booking)
      .set({ depositProofPublicId: null })
      .where(
        and(
          eq(Booking.accountId, accountId),
          inArray(Booking.depositProofPublicId, publicIds),
        ),
      )
      .returning({ id: Booking.id });
    return rows.length;
  };

  return { findExpiredProofs, findReferencedProofs, clearGoneProofs };
};

export type DepositProofPruneRepository = ReturnType<
  typeof createDepositProofPruneRepository
>;
