import type { TRPCRouterRecord } from "@trpc/server";

import {
  DepositBookingSchema,
  RejectDepositSchema,
  ResolveDepositSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import type { TRPCContext } from "../../trpc";
import type { DepositScope } from "./deposit.repository";
import { cloudinaryDepositProofs } from "../../lib/cloudinary-deposit-proofs";
import {
  createCallerFactory,
  createTRPCRouter,
  professionalProcedure,
} from "../../trpc";
import { createProfessionalCancellationHook } from "../booking/professional-cancellation";
import { waitlistHooks } from "../waitlist/waitlist.router";
import { createDepositRepository } from "./deposit.repository";
import { createDepositService } from "./deposit.service";

const deposits = createDepositService({
  repository: createDepositRepository(db),
  onCancelled: createProfessionalCancellationHook(waitlistHooks),
  onBooked: waitlistHooks.onBooked,
  proofs: cloudinaryDepositProofs,
});
const scope = ({ accountId, professionalId }: DepositScope) => ({
  accountId,
  professionalId,
});
// professionalProcedure resolves only individual accounts.
const individual = { kind: "individual" } as const;

export const createDepositRouter = () =>
  ({
    pendingDeposits: professionalProcedure.query(({ ctx }) =>
      deposits.pendingDeposits(scope(ctx), individual, ctx.auth.userId),
    ),
    approveDeposit: professionalProcedure
      .input(ResolveDepositSchema)
      .mutation(({ ctx, input }) =>
        deposits.approveDeposit(
          scope(ctx),
          individual,
          input.bookingId,
          input.receiptRevision,
        ),
      ),
    payAtVenue: professionalProcedure
      .input(ResolveDepositSchema)
      .mutation(({ ctx, input }) =>
        deposits.payAtVenue(
          scope(ctx),
          individual,
          input.bookingId,
          input.receiptRevision,
        ),
      ),
    rejectDeposit: professionalProcedure
      .input(RejectDepositSchema)
      .mutation(({ ctx, input }) =>
        deposits.rejectDeposit(
          scope(ctx),
          individual,
          input.bookingId,
          input.reason,
          input.receiptRevision,
        ),
      ),
    resolveLateDeposit: professionalProcedure
      .input(DepositBookingSchema)
      .mutation(({ ctx, input }) =>
        deposits.resolveLateDeposit(scope(ctx), individual, input.bookingId),
      ),
  }) satisfies TRPCRouterRecord;

// This caller is not mounted on appRouter: only the HTTP proxy serves the bytes.
const createReceiptCaller = createCallerFactory(
  createTRPCRouter({
    openProof: professionalProcedure
      .input(ResolveDepositSchema)
      .query(({ ctx, input }) =>
        deposits.openProof(
          scope(ctx),
          individual,
          input.bookingId,
          input.receiptRevision,
        ),
      ),
  }),
);

export const openDepositProof = (
  ctx: TRPCContext,
  bookingId: string,
  receiptRevision: string,
) => createReceiptCaller(ctx).openProof({ bookingId, receiptRevision });
