import type { z } from "zod";
import { TRPCError } from "@trpc/server";

import type {
  OnboardSchema,
  UpdateAccountSettingsSchema,
  UpdateProfileSchema,
} from "@acme/db";

import type { AccountRepository } from "./account.repository";
import { uniqueViolation } from "../../lib/pg-errors";

export interface AccountServiceDeps {
  repository: AccountRepository;
}

const CONFLICT_BY_CONSTRAINT: Record<string, string> = {
  professional_slug_unique: "Ese link ya está en uso, elegí otro",
  account_individual_owner_unique: "Ya creaste tu cuenta",
};

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "Cuenta no encontrada" });

export const createAccountService = ({ repository }: AccountServiceDeps) => {
  const me = (clerkUserId: string) =>
    repository.findContextByClerkUserId(clerkUserId);

  const onboard = async (
    clerkUserId: string,
    input: z.infer<typeof OnboardSchema>,
  ) => {
    try {
      return await repository.onboard(clerkUserId, input);
    } catch (error) {
      const violation = uniqueViolation(error);
      if (!violation) throw error;
      throw new TRPCError({
        code: "CONFLICT",
        message:
          CONFLICT_BY_CONSTRAINT[violation.constraint ?? ""] ??
          "Ya existe una cuenta con esos datos",
      });
    }
  };

  const updateProfile = async (
    accountId: string,
    professionalId: string,
    data: z.infer<typeof UpdateProfileSchema>,
  ) => {
    const row = await repository.updateProfessional(
      accountId,
      professionalId,
      data,
    );
    if (!row) throw notFound();
    return row;
  };

  const updateSettings = async (
    accountId: string,
    data: z.infer<typeof UpdateAccountSettingsSchema>,
  ) => {
    const row = await repository.updateAccount(accountId, data);
    if (!row) throw notFound();
    return row;
  };

  return { me, onboard, updateProfile, updateSettings };
};
export type AccountService = ReturnType<typeof createAccountService>;
