import { z } from "zod";

import { BookingDaySchema } from "@acme/db";

import type { ServiceWithUses } from "./agenda-copilot-proposal";
import type { createBookingService } from "./booking.service";
import { localDate } from "../../lib/calendar-day";
import {
  buildDayLog,
  buildProposal,
  isBookingRequest,
  isDayInPrompt,
  isDayLogRequest,
  isEveryClientListed,
  isNameInPrompt,
  isOneDayInPrompt,
  isTimeInPrompt,
} from "./agenda-copilot-proposal";

export interface ScheduleSelection {
  calls: { name: string; arguments: string }[];
  tokens?: number;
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
    const { calls } = await deps.select(prompt, today);
    if (calls.length > 1) throw new Error("Invalid schedule tool selection");
    const [call] = calls;
    if (!call) {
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
        proposalArgs.date !== today &&
        !isDayInPrompt(prompt, proposalArgs.clientName)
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
      const times = entries.map(({ time }) => time);
      // A written time proves only that it is somewhere in the request, so a repeated one may be
      // another client's hour reused for a client without one: ask.
      // shortcut: two clients really done at the same time are asked too; upgrade if that happens.
      if (
        new Set(times).size !== times.length ||
        !times.every((time) => isTimeInPrompt(time, prompt))
      )
        return ASK_ENTRIES;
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
      // The model may drop a client it has no time for; a word left over is that client.
      // shortcut: any unknown word asks too ("Guardalo"), safer than a table missing someone.
      const clientNames = entries.map(({ clientName }) => clientName);
      if (!isEveryClientListed(prompt, clientNames, serviceNames))
        return ASK_ENTRIES;
      // Every client is left out in turn, so "a Domingo" is never read as the day.
      if (
        date !== today &&
        !entries.every(({ clientName }) => isDayInPrompt(prompt, clientName))
      )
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
