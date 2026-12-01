import type { db as Db, DepositRejectionReason } from "@acme/db";
import {
  and,
  asc,
  Booking,
  eq,
  gt,
  isNotNull,
  isNull,
  or,
  Service,
  sql,
} from "@acme/db";

import { DEPOSIT_PROOF_PDF_SUFFIX } from "./deposit-proof-file";

export interface DepositScope {
  accountId: string;
  professionalId: string;
}

export type DepositResolution =
  | { status: "confirmed"; payAtVenue?: true }
  | { status: "cancelled"; reason: DepositRejectionReason };

export const createDepositRepository = (db: typeof Db) => {
  const owns = ({ accountId, professionalId }: DepositScope) =>
    and(
      eq(Booking.accountId, accountId),
      eq(Booking.professionalId, professionalId),
    );

  const livePending = (now: Date) =>
    and(
      eq(Booking.status, "pending_deposit"),
      or(isNull(Booking.holdExpiresAt), gt(Booking.holdExpiresAt, now)),
    );
  const latePending = () =>
    and(
      eq(Booking.status, "expired"),
      eq(Booking.lateProof, true),
      isNull(Booking.lateResolvedAt),
    );
  const receiptRevision = sql<string>`md5(${Booking.depositProofPublicId})`;

  const listPending = (scope: DepositScope, now: Date) =>
    db
      .select({
        bookingId: Booking.id,
        clientName: Booking.clientName,
        clientPhone: Booking.clientPhone,
        service: Service.name,
        startsAt: Booking.startsAt,
        amount: Booking.depositAmount,
        uploadedAt: Booking.depositProofUploadedAt,
        receiptRevision,
        lateReason: sql<"taken" | "phone_limit" | "started" | null>`case
          when ${Booking.status} <> 'expired' then null
          when ${Booking.depositProofUploadedAt} >= ${Booking.startsAt} then 'started'
          when ${Booking.holdExpiresAt} is null then 'phone_limit'
          else 'taken'
        end`,
        proofIsPdf: sql<boolean>`${Booking.depositProofPublicId} like ${`%${DEPOSIT_PROOF_PDF_SUFFIX}`}`,
      })
      .from(Booking)
      .leftJoin(
        Service,
        and(
          eq(Service.id, Booking.serviceId),
          eq(Service.accountId, Booking.accountId),
          eq(Service.professionalId, Booking.professionalId),
        ),
      )
      .where(
        and(
          owns(scope),
          or(livePending(now), latePending()),
          isNotNull(Booking.depositProofPublicId),
          isNotNull(Booking.depositProofUploadedAt),
        ),
      )
      .orderBy(asc(Booking.depositProofUploadedAt), asc(Booking.id));

  const findState = async (scope: DepositScope, id: string) => {
    const [booking] = await db
      .select({
        status: Booking.status,
        depositProofUploadedAt: Booking.depositProofUploadedAt,
        holdExpiresAt: Booking.holdExpiresAt,
      })
      .from(Booking)
      .where(and(owns(scope), eq(Booking.id, id)))
      .limit(1);
    return booking;
  };

  const resolve = async (
    scope: DepositScope,
    id: string,
    now: Date,
    resolution: DepositResolution,
    revision: string,
  ) => {
    const [updated] = await db
      .update(Booking)
      .set({
        status: resolution.status,
        depositResolvedAt: now,
        ...(resolution.status === "cancelled"
          ? {
              depositRejectionReason: resolution.reason,
              cancelledBy: "professional" as const,
              cancelledAt: now,
            }
          : resolution.payAtVenue
            ? { payAtVenue: true }
            : {}),
      })
      .where(
        and(
          owns(scope),
          eq(Booking.id, id),
          livePending(now),
          isNotNull(Booking.depositProofUploadedAt),
          eq(receiptRevision, revision),
        ),
      )
      .returning({
        id: Booking.id,
        kind: Booking.kind,
        startsAt: Booking.startsAt,
        clientPhone: Booking.clientPhone,
      });
    return updated;
  };

  // Only the revision the card showed: a replaced receipt is never served in its place.
  const findProof = async (
    scope: DepositScope,
    id: string,
    revision: string,
  ) => {
    const [proof] = await db
      .select({ publicId: Booking.depositProofPublicId })
      .from(Booking)
      .where(
        and(
          owns(scope),
          eq(Booking.id, id),
          isNotNull(Booking.depositProofPublicId),
          eq(receiptRevision, revision),
        ),
      )
      .limit(1);
    return proof;
  };

  const resolveLate = async (scope: DepositScope, id: string, at: Date) => {
    const [row] = await db
      .update(Booking)
      .set({ lateResolvedAt: at })
      .where(
        and(
          owns(scope),
          eq(Booking.id, id),
          latePending(),
          isNotNull(Booking.depositProofPublicId),
          isNotNull(Booking.depositProofUploadedAt),
        ),
      )
      .returning({ id: Booking.id });
    return row;
  };

  return { listPending, findState, resolve, resolveLate, findProof };
};

export type DepositRepository = ReturnType<typeof createDepositRepository>;
