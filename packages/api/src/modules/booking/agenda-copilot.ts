import { z } from "zod";

import { BookingDaySchema } from "@acme/db";

import type { ServiceWithUses } from "./agenda-copilot-proposal";
import type { createBookingService } from "./booking.service";
import { localDate } from "../../lib/calendar-day";
import {
  buildDayLog,
  buildProposal,
  isBookingRequest,
  isDateAsWritten,
  isDayLogRequest,
  isEachTimeWithItsClient,
  isEveryClientListed,
  isNameInPrompt,
  isOffTopicRequest,
  isOneDayInPrompt,
  isTimeInPrompt,
} from "./agenda-copilot-proposal";

export interface ScheduleModelUsage {
  model: string;
  promptTokens: number | null;
  cachedPromptTokens: number | null;
  completionTokens: number | null;
}

/** The model call failed; `usage` is set when the provider billed it anyway. */
export class ModelCallFailedError extends Error {
  constructor(readonly usage?: ScheduleModelUsage) {
    super("Schedule model unavailable");
  }
}

export interface ScheduleSelection {
  calls: { name: string; arguments: string }[];
  tokens?: number;
  usage?: ScheduleModelUsage;
  /** The model answered OFF_TOPIC: the request is not about the agenda. */
  offTopic?: boolean;
}

export type SelectSchedule = (
  prompt: string,
  today: string,
) => Promise<ScheduleSelection>;

type Day = Awaited<ReturnType<ReturnType<typeof createBookingService>["day"]>>;
type ScheduleEntry = Pick<
  Day["bookings"][number],
  "startsAt" | "endsAt" | "kind" | "status" | "service"
>;
export type AgendaCopilotResult =
  | ReturnType<typeof buildProposal>
  | ReturnType<typeof buildDayLog>
  | {
      kind: "schedule";
      date: string;
      timezone: string;
      bookings: (Omit<ScheduleEntry, "service"> & {
        serviceName: string | null;
      })[];
    };

const EntrySchema = z
  .object({
    clientName: z.string().trim().min(1).max(255),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    serviceName: z.string().trim().max(100).nullish(),
  })
  .strict();
const ProposalArgsSchema = BookingDaySchema.merge(EntrySchema).strict();
const DayLogArgsSchema = BookingDaySchema.extend({
  entries: z.array(EntrySchema).min(1).max(20),
}).strict();

const ASK_ENTRIES: AgendaCopilotResult = {
  kind: "clarify",
  question:
    "¿Qué turnos hiciste? Escribí el cliente y la hora de cada uno. Por ejemplo: «Hoy hice a Juan a las 10 y a Pedro a las 11».",
};

const ASK_LOG_DAY: AgendaCopilotResult = {
  kind: "clarify",
  question:
    "¿Para qué día? Escribí el pedido completo. Por ejemplo: «Ayer hice a Juan a las 10 y a Pedro a las 11».",
};

const ASK_WHO_AND_WHEN: AgendaCopilotResult = {
  kind: "clarify",
  question:
    "¿Para quién y a qué hora? Por ejemplo: «Agendame a Juan mañana a las 15».",
};

/** The answer to anything that is not the agenda; the service tells it apart by identity. */
export const OFF_TOPIC: AgendaCopilotResult = {
  kind: "clarify",
  question:
    "Solo puedo ayudarte con tu agenda: consultar un día, agendar un cliente o registrar los turnos que hiciste.",
};

const ASK_WHICH_DAY: AgendaCopilotResult = {
  kind: "clarify",
  question:
    "¿Para qué día? Escribí el pedido completo. Por ejemplo: «Agendame a Juan el 15/3 a las 16».",
};

export const createAgendaCopilot =
  (deps: {
    select: SelectSchedule;
    day: (
      accountId: string,
      professionalId: string,
      date: string,
    ) => Promise<{ bookings: ScheduleEntry[] }>;
    services: (
      accountId: string,
      professionalId: string,
    ) => Promise<ServiceWithUses[]>;
    now?: () => Date;
  }) =>
  async (
    scope: { accountId: string; professionalId: string; timezone: string },
    prompt: string,
  ): Promise<AgendaCopilotResult> => {
    const now = deps.now?.() ?? new Date();
    const today = localDate(now, scope.timezone);
    if (isOffTopicRequest(prompt)) return OFF_TOPIC;
    const { calls, offTopic } = await deps.select(prompt, today);
    if (calls.length > 1) throw new Error("Invalid schedule tool selection");
    const [call] = calls;
    if (!call) {
      if (offTopic) return OFF_TOPIC;
      if (isDayLogRequest(prompt)) return ASK_ENTRIES;
      return isBookingRequest(prompt) ? ASK_WHO_AND_WHEN : { kind: "clarify" };
    }
    const args: unknown = JSON.parse(call.arguments);

    if (call.name === "propose_appointment") {
      const parsed = ProposalArgsSchema.safeParse(args);
      // The model's arguments are untrusted: a missing, malformed or made-up field becomes a
      // question for the professional, never an error.
      if (!parsed.success || !isTimeInPrompt(parsed.data.time, prompt))
        return ASK_WHO_AND_WHEN;
      const proposalArgs = parsed.data;
      const services = await deps.services(
        scope.accountId,
        scope.professionalId,
      );
      const serviceNames = services.map(({ name }) => name);
      if (!isNameInPrompt(proposalArgs.clientName, prompt, serviceNames))
        return ASK_WHO_AND_WHEN;
      // A missing day means today. Another date is either a model guess or a day we do not
      // recognize ("Navidad"), so neither date is safe to show.
      if (
        !isDateAsWritten(prompt, proposalArgs.date, today, [
          proposalArgs.clientName,
        ])
      )
        return ASK_WHICH_DAY;
      return buildProposal({
        args: proposalArgs,
        services,
        timezone: scope.timezone,
        now,
      });
    }

    if (call.name === "propose_day_log") {
      // Same rules as one proposal, for every row: untrusted arguments become a question.
      const parsed = DayLogArgsSchema.safeParse(args);
      if (!parsed.success) return ASK_ENTRIES;
      const { date, entries } = parsed.data;
      const services = await deps.services(
        scope.accountId,
        scope.professionalId,
      );
      const serviceNames = services.map(({ name }) => name);
      if (
        !entries.every(({ clientName }) =>
          isNameInPrompt(clientName, prompt, serviceNames),
        )
      )
        return ASK_ENTRIES;
      // Names and times are each written, but a swapped pair is not: each time goes with its client.
      // shortcut: a time written before its client ("a las 10 Juan") is asked; upgrade if it shows up.
      if (!isEachTimeWithItsClient(prompt, entries)) return ASK_ENTRIES;
      // The model may drop a client it has no time for; a word left over is that client.
      // shortcut: any unknown word asks too ("Guardalo"), safer than a table missing someone.
      const clientNames = entries.map(({ clientName }) => clientName);
      // A service the catalog lacks ("masaje") is the model's, so the professional picks it.
      const writtenServices = entries.map(
        ({ serviceName }) => serviceName ?? "",
      );
      if (
        !isEveryClientListed(prompt, clientNames, [
          ...serviceNames,
          ...writtenServices,
        ])
      )
        return ASK_ENTRIES;
      // Every client is left out in turn, so "a Domingo" is never read as the day.
      if (!isDateAsWritten(prompt, date, today, clientNames))
        return ASK_LOG_DAY;
      return buildDayLog({
        date,
        entries,
        services,
        timezone: scope.timezone,
      });
    }

    if (call.name !== "get_schedule")
      throw new Error("Invalid schedule tool selection");
    const { date } = BookingDaySchema.strict().parse(args);
    // The model may still default a missing day or read a range as one day.
    if (!isOneDayInPrompt(prompt)) return { kind: "clarify" };
    const day = await deps.day(scope.accountId, scope.professionalId, date);

    return {
      kind: "schedule",
      date,
      timezone: scope.timezone,
      bookings: day.bookings.map(
        ({ startsAt, endsAt, kind, status, service }) => ({
          startsAt,
          endsAt,
          kind,
          status,
          serviceName: service?.name ?? null,
        }),
      ),
    };
  };
