import type { z } from "zod";
import { TRPCError } from "@trpc/server";

import type { CreateTenantSchema, UpdateTenantSchema } from "@acme/db";

import type { TenantRepository } from "./tenant.repository";
import { isUniqueViolation } from "../../lib/pg-errors";

export interface TenantServiceDeps {
  repository: TenantRepository;
}

/** Port other modules depend on to turn the Clerk org id into the tenant id. */
export interface TenantPort {
  resolveTenantId(orgId: string): Promise<string>;
}

export const createTenantService = ({ repository }: TenantServiceDeps) => {
  const current = (orgId: string) => repository.findByOrgId(orgId);

  const resolveTenantId = async (orgId: string) => {
    const tenant = await repository.findByOrgId(orgId);
    if (!tenant) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "La barbería todavía no está configurada",
      });
    }
    return tenant.id;
  };

  const create = async (
    orgId: string,
    input: z.infer<typeof CreateTenantSchema>,
  ) => {
    if (await repository.findByOrgId(orgId)) {
      throw new TRPCError({
        code: "CONFLICT",
        message: "Este negocio ya tiene una barbería configurada",
      });
    }
    try {
      return await repository.insert({ ...input, clerkOrgId: orgId });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new TRPCError({
        code: "CONFLICT",
        message: "Ese identificador ya está en uso",
      });
    }
  };

  const update = async (
    orgId: string,
    input: z.infer<typeof UpdateTenantSchema>,
  ) => {
    const row = await repository.update(orgId, input);
    if (!row) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "La barbería todavía no está configurada",
      });
    }
    return row;
  };

  return { current, create, update, resolveTenantId };
};
export type TenantService = ReturnType<typeof createTenantService>;
