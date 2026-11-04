import type { TRPCRouterRecord } from "@trpc/server";

import { CreateTenantSchema, UpdateTenantSchema } from "@acme/db";
import { db } from "@acme/db/client";

import { orgProcedure } from "../../trpc";
import { createTenantRepository } from "./tenant.repository";
import { createTenantService } from "./tenant.service";

const service = createTenantService({ repository: createTenantRepository(db) });

export const createTenantRouter = (): TRPCRouterRecord => ({
  // `manage_own_agenda` is the lowest capability: any org member (owner or barber).
  current: orgProcedure("manage_own_agenda").query(({ ctx }) =>
    service.current(ctx.orgId),
  ),
  create: orgProcedure("manage_staff")
    .input(CreateTenantSchema)
    .mutation(({ ctx, input }) => service.create(ctx.orgId, input)),
  update: orgProcedure("manage_staff")
    .input(UpdateTenantSchema)
    .mutation(({ ctx, input }) => service.update(ctx.orgId, input)),
});
