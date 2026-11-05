import type { TRPCRouterRecord } from "@trpc/server";

import {
  CreateScheduleExceptionSchema,
  DeleteScheduleExceptionSchema,
  ListScheduleExceptionsSchema,
  SetWeeklyScheduleSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import { professionalProcedure } from "../../trpc";
import { createScheduleRepository } from "./schedule.repository";
import { createScheduleService } from "./schedule.service";

const schedule = createScheduleService({
  repository: createScheduleRepository(db),
});

export const createScheduleRouter = () =>
  ({
    getWeekly: professionalProcedure.query(({ ctx }) =>
      schedule.getWeekly(ctx.accountId, ctx.professionalId),
    ),
    setWeekly: professionalProcedure
      .input(SetWeeklyScheduleSchema)
      .mutation(({ ctx, input }) =>
        schedule.setWeekly(ctx.accountId, ctx.professionalId, input.rows),
      ),
    listExceptions: professionalProcedure
      .input(ListScheduleExceptionsSchema)
      .query(({ ctx, input }) =>
        schedule.listExceptions(
          ctx.accountId,
          ctx.professionalId,
          input.from,
          input.to,
        ),
      ),
    createException: professionalProcedure
      .input(CreateScheduleExceptionSchema)
      .mutation(({ ctx, input }) =>
        schedule.createException(ctx.accountId, ctx.professionalId, input),
      ),
    deleteException: professionalProcedure
      .input(DeleteScheduleExceptionSchema)
      .mutation(({ ctx, input }) =>
        schedule.deleteException(ctx.accountId, ctx.professionalId, input.id),
      ),
  }) satisfies TRPCRouterRecord;
