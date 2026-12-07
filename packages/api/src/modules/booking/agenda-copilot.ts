import { z } from "zod";

import { BookingDaySchema } from "@acme/db";

import type { ServiceWithUses } from "./agenda-copilot-proposal";
import type { createBookingService } from "./booking.service";
import { localDate } from "../../lib/calendar-day";
import {
  buildProposal,
  isBookingRequest,
  isDayInPrompt,
  isNameInPrompt,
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
  | {
      kind: "schedule";
      date: string;
      timezone: string;
      bookings: (Omit<ScheduleEntry, "service"> & {
        serviceName: string | null;
      })[];
    };

const ProposalArgsSchema = BookingDaySchema.extend({
  clientName: z.string().trim().min(1).max(255),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  serviceName: z.string().trim().max(100).nullish(),
}).strict();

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
    if (!call)
      return isBookingRequest(prompt) ? ASK_WHO_AND_WHEN : { kind: "clarify" };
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

    if (call.name !== "get_schedule")
      throw new Error("Invalid schedule tool selection");
    const { date } = BookingDaySchema.strict().parse(args);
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
