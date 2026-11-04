import type { TRPCRouterRecord } from "@trpc/server";

import {
  CreateProfessionalServiceSchema,
  CreateServiceSchema,
  ListOfferingsSchema,
  RemoveOfferingSchema,
  SetActiveSchema,
  UpdateServiceInputSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import { orgProcedure } from "../../trpc";
import { createProfessionalRepository } from "../professional/professional.repository";
import { createTenantRepository } from "../tenant/tenant.repository";
import { createTenantService } from "../tenant/tenant.service";
import { createServiceRepository } from "./service.repository";
import { createServiceService } from "./service.service";

const service = createServiceService({
  repository: createServiceRepository(db),
  tenantPort: createTenantService({ repository: createTenantRepository(db) }),
  professionalPort: createProfessionalRepository(db),
});

export const createServiceRouter = (): TRPCRouterRecord => ({
  // `manage_own_agenda` = any org member (owner or barber).
  list: orgProcedure("manage_own_agenda").query(({ ctx }) =>
    service.list(ctx.orgId),
  ),
  listOfferings: orgProcedure("manage_own_agenda")
    .input(ListOfferingsSchema)
    .query(({ ctx, input }) => service.listOfferings(ctx.orgId, input)),
  create: orgProcedure("manage_services")
    .input(CreateServiceSchema)
    .mutation(({ ctx, input }) => service.create(ctx.orgId, input)),
  update: orgProcedure("manage_services")
    .input(UpdateServiceInputSchema)
    .mutation(({ ctx, input }) =>
      service.update(ctx.orgId, input.id, input.data),
    ),
  setActive: orgProcedure("manage_services")
    .input(SetActiveSchema)
    .mutation(({ ctx, input }) =>
      service.setActive(ctx.orgId, input.id, input.isActive),
    ),
  setOffering: orgProcedure("manage_services")
    .input(CreateProfessionalServiceSchema)
    .mutation(({ ctx, input }) => service.setOffering(ctx.orgId, input)),
  removeOffering: orgProcedure("manage_services")
    .input(RemoveOfferingSchema)
    .mutation(({ ctx, input }) => service.removeOffering(ctx.orgId, input)),
});
