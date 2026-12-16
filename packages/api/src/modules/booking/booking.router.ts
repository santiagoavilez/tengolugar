import type { TRPCRouterRecord } from "@trpc/server";
import { z } from "zod";

import {
  AttendanceStatsSchema,
  BookingDaySchema,
  CancelBookingSchema,
  CreateAppointmentSchema,
  CreateBlockSchema,
  MarkAttendanceSchema,
  MarkReminderSentSchema,
  ResolveCopilotAnswerSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import type { ClientRecordsPort } from "../clients/clients.service";
import { isDemoUser } from "../../lib/demo";
import { createWhatsAppBudget } from "../../lib/whatsapp-budget";
import { createWhatsAppCancellationSender } from "../../lib/whatsapp-cancellation-sender";
import {
  anyAccessProfessionalProcedure,
  nonDemoProfessionalProcedure,
  professionalProcedure,
} from "../../trpc";
import { checkUserRateLimit } from "../rate-limit/rate-limit.procedure";
import { waitlistHooks } from "../waitlist/waitlist.router";
import { createWhatsAppMessageRepository } from "../whatsapp-message/whatsapp-message.repository";
import {
  configuredAgendaSelector,
  copilotLimits,
  traceSecret,
} from "./agenda-copilot-config";
import { TRACE_RETENTION_MS } from "./agenda-copilot-trace";
import { createAgendaCopilotTraceRepository } from "./agenda-copilot-trace.repository";
import { createAgendaCopilotUsageRepository } from "./agenda-copilot-usage.repository";
import { createAgendaCopilotService } from "./agenda-copilot.service";
import { createBookingRepository } from "./booking.repository";
import { createBookingService } from "./booking.service";

const repository = createBookingRepository(db);
const booking = createBookingService({
  repository,
  waitlist: waitlistHooks,
  whatsappBudget: createWhatsAppBudget(
    createWhatsAppMessageRepository(db).countSent,
  ),
  whatsappCancellation: createWhatsAppCancellationSender({
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
    production: process.env.NODE_ENV === "production",
    record: createWhatsAppMessageRepository(db).record,
  }),
  isDemoUser,
});

const copilotTraceSecret = traceSecret(process.env);
const copilotTraces = createAgendaCopilotTraceRepository(db);

/** Deletes copilot traces older than 30 days; run by the hourly cron. */
export const purgeCopilotTraces = () =>
  copilotTraces.deleteBefore(new Date(Date.now() - TRACE_RETENTION_MS));

const agendaCopilot = createAgendaCopilotService({
  selector: configuredAgendaSelector,
  usage: createAgendaCopilotUsageRepository(db),
  limits: () => copilotLimits(process.env),
  traces: copilotTraceSecret
    ? {
        secret: copilotTraceSecret,
        record: copilotTraces.record,
      }
    : undefined,
  accounts: {
    timezoneOf: async (accountId) =>
      (await repository.findAccount(accountId))?.timezone,
  },
  rateLimit: (userId) =>
    checkUserRateLimit({ name: "agendaCopilot", limit: 20 }, userId),
  day: booking.day,
  services: repository.listActiveServicesWithUses,
});

export const clientRecords: ClientRecordsPort = {
  findClient: (...args) => booking.findClientRecord(...args),
};

export const createBookingRouter = () =>
  ({
    askSchedule: nonDemoProfessionalProcedure
      .input(z.object({ prompt: z.string().trim().min(1).max(500) }).strict())
      .mutation(({ ctx, input }) =>
        agendaCopilot.ask(
          {
            accountId: ctx.accountId,
            professionalId: ctx.professionalId,
            userId: ctx.auth.userId,
            plan: ctx.plan,
          },
          input.prompt,
        ),
      ),
    resolveCopilotAnswer: nonDemoProfessionalProcedure
      .input(ResolveCopilotAnswerSchema)
      .mutation(({ ctx, input }) =>
        agendaCopilot.resolve(ctx.accountId, input.usageId, input.resolution),
      ),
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
