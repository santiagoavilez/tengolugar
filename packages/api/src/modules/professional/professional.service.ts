import type { z } from "zod";
import { TRPCError } from "@trpc/server";

import type {
  CreateProfessionalSchema,
  UpdateProfessionalSchema,
} from "@acme/db";

import type { TenantPort } from "../tenant/tenant.service";
import type { ProfessionalRepository } from "./professional.repository";
import { isUniqueViolation } from "../../lib/pg-errors";

/** Whether a Clerk user belongs to the organization. */
export interface OrgMembershipPort {
  isMember(orgId: string, userId: string): Promise<boolean>;
}

export interface ProfessionalServiceDeps {
  repository: ProfessionalRepository;
  tenantPort: TenantPort;
  membershipPort: OrgMembershipPort;
}

export const createProfessionalService = ({
  repository,
  tenantPort,
  membershipPort,
}: ProfessionalServiceDeps) => {
  const assertMember = async (orgId: string, clerkUserId?: string | null) => {
    if (!clerkUserId) return;
    if (await membershipPort.isMember(orgId, clerkUserId)) return;
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "El usuario no pertenece a este negocio",
    });
  };

  const mapConflict = (error: unknown): never => {
    if (!isUniqueViolation(error)) throw error;
    throw new TRPCError({
      code: "CONFLICT",
      message: "Ya existe un barbero con ese identificador o usuario",
    });
  };

  const list = async (orgId: string) =>
    repository.list(await tenantPort.resolveTenantId(orgId));

  const me = async (orgId: string, userId: string) =>
    repository.findByClerkUserId(
      await tenantPort.resolveTenantId(orgId),
      userId,
    );

  const create = async (
    orgId: string,
    input: z.infer<typeof CreateProfessionalSchema>,
  ) => {
    const tenantId = await tenantPort.resolveTenantId(orgId);
    await assertMember(orgId, input.clerkUserId);
    try {
      return await repository.insert(tenantId, input);
    } catch (error) {
      return mapConflict(error);
    }
  };

  const update = async (
    orgId: string,
    id: string,
    input: z.infer<typeof UpdateProfessionalSchema>,
  ) => {
    const tenantId = await tenantPort.resolveTenantId(orgId);
    await assertMember(orgId, input.clerkUserId);
    let row;
    try {
      row = await repository.update(tenantId, id, input);
    } catch (error) {
      return mapConflict(error);
    }
    if (!row) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Barbero no encontrado",
      });
    }
    return row;
  };

  // Soft delete: bookings keep referencing the barber.
  const setActive = (orgId: string, id: string, isActive: boolean) =>
    update(orgId, id, { isActive });

  return { list, me, create, update, setActive };
};
export type ProfessionalService = ReturnType<typeof createProfessionalService>;
