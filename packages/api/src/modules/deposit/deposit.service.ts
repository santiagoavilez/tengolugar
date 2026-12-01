import { TRPCError } from "@trpc/server";

import type { DepositRejectionReason } from "@acme/db";

import type { ProfessionalCancellationHook } from "../booking/professional-cancellation";
import type { WaitlistHooks } from "../waitlist/waitlist.service";
import type { DepositAccess } from "./deposit-policy";
import type {
  DepositRepository,
  DepositResolution,
  DepositScope,
} from "./deposit.repository";
import { visiblePhone } from "../demo/demo-phone";
import { canResolveDeposits } from "./deposit-policy";
import { depositState, transitionDeposit } from "./deposit-transition";

export interface DepositProofReaderPort {
  read: (
    publicId: string,
  ) => Promise<{ body: ReadableStream<Uint8Array>; contentType: string }>;
}

function requireAccess(access: DepositAccess) {
  if (!canResolveDeposits(access))
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "No tenés permiso para gestionar señas.",
    });
}

const alreadyResolved = () =>
  new TRPCError({
    code: "PRECONDITION_FAILED",
    message: "Esta seña ya fue resuelta o venció",
  });

export const createDepositService = ({
  repository,
  onCancelled,
  onBooked,
  proofs,
  now = () => new Date(),
}: {
  repository: DepositRepository;
  onCancelled: ProfessionalCancellationHook;
  onBooked?: WaitlistHooks["onBooked"];
  proofs: DepositProofReaderPort;
  now?: () => Date;
}) => {
  const resolve = async (
    scope: DepositScope,
    access: DepositAccess,
    id: string,
    receiptRevision: string,
    resolution: DepositResolution,
  ) => {
    requireAccess(access);
    const booking = await repository.findState(scope, id);
    const current = now();
    const action =
      resolution.status === "cancelled"
        ? "reject"
        : resolution.payAtVenue
          ? "pay_at_venue"
          : "approve";
    if (
      !booking ||
      (booking.holdExpiresAt && booking.holdExpiresAt <= current) ||
      transitionDeposit(depositState(booking), action) !== resolution.status
    )
      throw alreadyResolved();

    const updated = await repository.resolve(
      scope,
      id,
      current,
      resolution,
      receiptRevision,
    );
    if (!updated)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message:
          "El comprobante cambió o la seña ya no está pendiente. Revisá el estado y volvé a intentar.",
      });
    if (resolution.status === "cancelled") await onCancelled(scope, updated);
    else
      await onBooked?.(
        scope.professionalId,
        updated.clientPhone,
        scope.accountId,
      );
    return { id: updated.id, status: resolution.status };
  };

  return {
    async pendingDeposits(
      scope: DepositScope,
      access: DepositAccess,
      clerkUserId: string,
    ) {
      requireAccess(access);
      const deposits = await repository.listPending(scope, now());
      return deposits.map((deposit) => ({
        ...deposit,
        clientPhone: visiblePhone(deposit.clientPhone, clerkUserId),
      }));
    },
    approveDeposit: (
      scope: DepositScope,
      access: DepositAccess,
      id: string,
      receiptRevision: string,
    ) => resolve(scope, access, id, receiptRevision, { status: "confirmed" }),
    payAtVenue: (
      scope: DepositScope,
      access: DepositAccess,
      id: string,
      receiptRevision: string,
    ) =>
      resolve(scope, access, id, receiptRevision, {
        status: "confirmed",
        payAtVenue: true,
      }),
    rejectDeposit: (
      scope: DepositScope,
      access: DepositAccess,
      id: string,
      reason: DepositRejectionReason,
      receiptRevision: string,
    ) =>
      resolve(scope, access, id, receiptRevision, {
        status: "cancelled",
        reason,
      }),
    async resolveLateDeposit(
      scope: DepositScope,
      access: DepositAccess,
      id: string,
    ) {
      requireAccess(access);
      const resolved = await repository.resolveLate(scope, id, now());
      if (!resolved)
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Este comprobante tardío ya no está pendiente.",
        });
      return resolved;
    },
    async openProof(
      scope: DepositScope,
      access: DepositAccess,
      id: string,
      revision: string,
    ) {
      requireAccess(access);
      const proof = await repository.findProof(scope, id, revision);
      if (!proof?.publicId)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "No encontramos el comprobante.",
        });
      return proofs.read(proof.publicId);
    },
  };
};
