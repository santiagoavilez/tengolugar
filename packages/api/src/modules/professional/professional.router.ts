import type { TRPCRouterRecord } from "@trpc/server";

import {
  CreateProfessionalSchema,
  SetActiveSchema,
  UpdateProfessionalInputSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import { orgProcedure } from "../../trpc";
import { createTenantRepository } from "../tenant/tenant.repository";
import { createTenantService } from "../tenant/tenant.service";
import { createClerkOrgMembershipPort } from "./clerk-org-membership";
import { createProfessionalRepository } from "./professional.repository";
import { createProfessionalService } from "./professional.service";

const service = createProfessionalService({
  repository: createProfessionalRepository(db),
  tenantPort: createTenantService({ repository: createTenantRepository(db) }),
  membershipPort: createClerkOrgMembershipPort(
    process.env.CLERK_SECRET_KEY ?? "",
  ),
});

export const createProfessionalRouter = (): TRPCRouterRecord => ({
  // `manage_own_agenda` = any org member (owner or barber).
  list: orgProcedure("manage_own_agenda").query(({ ctx }) =>
    service.list(ctx.orgId),
  ),
  me: orgProcedure("manage_own_agenda").query(({ ctx }) =>
    service.me(ctx.orgId, ctx.auth.userId),
  ),
  create: orgProcedure("manage_staff")
    .input(CreateProfessionalSchema)
    .mutation(({ ctx, input }) => service.create(ctx.orgId, input)),
  update: orgProcedure("manage_staff")
    .input(UpdateProfessionalInputSchema)
    .mutation(({ ctx, input }) =>
      service.update(ctx.orgId, input.id, input.data),
    ),
  setActive: orgProcedure("manage_staff")
    .input(SetActiveSchema)
    .mutation(({ ctx, input }) =>
      service.setActive(ctx.orgId, input.id, input.isActive),
    ),
});
