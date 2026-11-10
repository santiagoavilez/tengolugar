import type { TRPCRouterRecord } from "@trpc/server";

import {
  AttendanceStatsSchema,
  BookingDaySchema,
  CancelBookingSchema,
  CreateAppointmentSchema,
  CreateBlockSchema,
  MarkAttendanceSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import { professionalProcedure } from "../../trpc";
import { createBookingRepository } from "./booking.repository";
import { createBookingService } from "./booking.service";

const booking = createBookingService({
  repository: createBookingRepository(db),
});

export const createBookingRouter = () =>
  ({
    day: professionalProcedure
      .input(BookingDaySchema)
      .query(({ ctx, input }) =>
        booking.day(ctx.accountId, ctx.professionalId, input.date),
      ),
    createBlock: professionalProcedure
      .input(CreateBlockSchema)
      .mutation(({ ctx, input }) =>
        booking.createBlock(
          ctx.accountId,
          ctx.professionalId,
          ctx.auth.userId,
          input,
        ),
      ),
    createAppointment: professionalProcedure
      .input(CreateAppointmentSchema)
      .mutation(({ ctx, input }) =>
        booking.createAppointment(
          ctx.accountId,
          ctx.professionalId,
          ctx.auth.userId,
          input,
        ),
      ),
    cancel: professionalProcedure
      .input(CancelBookingSchema)
      .mutation(({ ctx, input }) =>
        booking.cancel(ctx.accountId, ctx.professionalId, input.id),
      ),
    markAttendance: professionalProcedure
      .input(MarkAttendanceSchema)
      .mutation(({ ctx, input }) =>
        booking.markAttendance(
          ctx.accountId,
          ctx.professionalId,
          input.id,
          input.status,
        ),
      ),
    attendanceStats: professionalProcedure
      .input(AttendanceStatsSchema)
      .query(({ ctx, input }) =>
        booking.attendanceStats(
          ctx.accountId,
          ctx.professionalId,
          input.from,
          input.to,
        ),
      ),
  }) satisfies TRPCRouterRecord;
