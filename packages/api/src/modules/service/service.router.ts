import type { TRPCRouterRecord } from "@trpc/server";

import {
  CreateServiceSchema,
  SetServiceActiveSchema,
  UpdateServiceInputSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import { professionalProcedure } from "../../trpc";
import { createServiceRepository } from "./service.repository";
import { createServiceService } from "./service.service";

const service = createServiceService({
  repository: createServiceRepository(db),
});

export const createServiceRouter = () =>
  ({
    list: professionalProcedure.query(({ ctx }) =>
      service.list(ctx.accountId, ctx.professionalId),
    ),
    create: professionalProcedure
      .input(CreateServiceSchema)
      .mutation(({ ctx, input }) =>
        service.create(ctx.accountId, ctx.professionalId, input),
      ),
    update: professionalProcedure
      .input(UpdateServiceInputSchema)
      .mutation(({ ctx, input }) =>
        service.update(ctx.accountId, ctx.professionalId, input.id, input.data),
      ),
    setActive: professionalProcedure
      .input(SetServiceActiveSchema)
      .mutation(({ ctx, input }) =>
        service.setActive(
          ctx.accountId,
          ctx.professionalId,
          input.id,
          input.isActive,
        ),
      ),
  }) satisfies TRPCRouterRecord;
