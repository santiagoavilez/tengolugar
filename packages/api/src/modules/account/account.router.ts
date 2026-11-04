import type { TRPCRouterRecord } from "@trpc/server";

import {
  OnboardSchema,
  UpdateAccountSettingsSchema,
  UpdateProfileSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import { professionalProcedure, protectedProcedure } from "../../trpc";
import { createAccountRepository } from "./account.repository";
import { createAccountService } from "./account.service";

const service = createAccountService({
  repository: createAccountRepository(db),
});

// No return annotation: it would erase the procedure types the web client infers.
export const createAccountRouter = () =>
  ({
    me: protectedProcedure.query(({ ctx }) => service.me(ctx.auth.userId)),
    onboard: protectedProcedure
      .input(OnboardSchema)
      .mutation(({ ctx, input }) => service.onboard(ctx.auth.userId, input)),
    // The slug is not editable: changing it would break shared links.
    updateProfile: professionalProcedure
      .input(UpdateProfileSchema)
      .mutation(({ ctx, input }) =>
        service.updateProfile(ctx.accountId, ctx.professionalId, input),
      ),
    updateSettings: professionalProcedure
      .input(UpdateAccountSettingsSchema)
      .mutation(({ ctx, input }) =>
        service.updateSettings(ctx.accountId, input),
      ),
  }) satisfies TRPCRouterRecord;
