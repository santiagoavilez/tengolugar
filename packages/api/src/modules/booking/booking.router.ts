import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import {
  AttendanceStatsSchema,
  BookingDaySchema,
  CancelBookingSchema,
  CreateAppointmentSchema,
  CreateBlockSchema,
  MarkAttendanceSchema,
  MarkReminderSentSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import type { ClientRecordsPort } from "../clients/clients.service";
import { isDemoUser } from "../../lib/demo";
import { createWhatsAppCancellationSender } from "../../lib/whatsapp-cancellation-sender";
import {
  anyAccessProfessionalProcedure,
  nonDemoProfessionalProcedure,
  professionalProcedure,
} from "../../trpc";
import { checkUserRateLimit } from "../rate-limit/rate-limit.procedure";
import { waitlistHooks } from "../waitlist/waitlist.router";
import { createWhatsAppMessageRepository } from "../whatsapp-message/whatsapp-message.repository";
import { createAgendaCopilot } from "./agenda-copilot";
import { createBookingRepository } from "./booking.repository";
import { createBookingService } from "./booking.service";

const repository = createBookingRepository(db);
const booking = createBookingService({
  repository,
  waitlist: waitlistHooks,
  whatsappCancellation: createWhatsAppCancellationSender({
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
    production: process.env.NODE_ENV === "production",
    record: createWhatsAppMessageRepository(db).record,
  }),
  isDemoUser,
});

export const clientRecords: ClientRecordsPort = {
  findClient: (...args) => booking.findClientRecord(...args),
};

export const createBookingRouter = () =>
  ({
    askSchedule: nonDemoProfessionalProcedure
      .input(z.object({ prompt: z.string().trim().min(1).max(160) }).strict())
      .mutation(async ({ ctx, input }) => {
        const select = ctx.selectAgendaSchedule;
        if (!select) throw new TRPCError({ code: "NOT_FOUND" });

        const account = await repository.findAccount(ctx.accountId);
        if (!account) throw new TRPCError({ code: "NOT_FOUND" });
        await checkUserRateLimit(
          { name: "agendaCopilot", limit: 8 },
          ctx.auth.userId,
        );

        try {
          const ask = createAgendaCopilot({
            select,
            day: booking.day,
          });
          return await ask(
            {
              accountId: ctx.accountId,
              professionalId: ctx.professionalId,
              timezone: account.timezone,
            },
            input.prompt,
          );
        } catch {
          // Provider errors may contain the request. Do not forward the cause.
          throw new TRPCError({
            code: "SERVICE_UNAVAILABLE",
            message: "No se pudo consultar el asistente.",
          });
        }
      }),
    day: professionalProcedure
      .input(BookingDaySchema)
      .query(({ ctx, input }) =>
        booking.day(
          ctx.accountId,
          ctx.professionalId,
          input.date,
          ctx.auth.userId,
        ),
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
    // Read-only accounts can still cancel, so a client is never left waiting.
    cancel: anyAccessProfessionalProcedure
      .input(CancelBookingSchema)
      .mutation(({ ctx, input }) =>
        booking.cancel(
          ctx.accountId,
          ctx.professionalId,
          input.id,
          input.reason,
          ctx.auth.userId,
        ),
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
    /** Tomorrow's clients to remind by WhatsApp (no push, booked 48 h ahead). */
    reminderList: professionalProcedure.query(({ ctx }) =>
      booking.reminderList(ctx.accountId, ctx.professionalId, ctx.auth.userId),
    ),
    /** Everyone who booked with the barber: name, number, count, last one. */
    clients: professionalProcedure.query(({ ctx }) =>
      booking.clients(ctx.accountId, ctx.professionalId, ctx.auth.userId),
    ),
    markReminderSent: professionalProcedure
      .input(MarkReminderSentSchema)
      .mutation(({ ctx, input }) =>
        booking.markReminderSent(ctx.accountId, ctx.professionalId, input.id),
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
    incomeSummary: professionalProcedure
      .input(AttendanceStatsSchema)
      .query(({ ctx, input }) =>
        booking.incomeSummary(
          ctx.accountId,
          ctx.professionalId,
          input.from,
          input.to,
        ),
      ),
  }) satisfies TRPCRouterRecord;
