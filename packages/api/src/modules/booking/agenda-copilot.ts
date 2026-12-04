import { BookingDaySchema } from "@acme/db";

import type { createBookingService } from "./booking.service";
import { localDate } from "../../lib/calendar-day";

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

export const createAgendaCopilot =
  (deps: {
    select: SelectSchedule;
    day: (
      accountId: string,
      professionalId: string,
      date: string,
    ) => Promise<{ bookings: ScheduleEntry[] }>;
    now?: () => Date;
  }) =>
  async (
    scope: { accountId: string; professionalId: string; timezone: string },
    prompt: string,
  ) => {
    const today = localDate((deps.now ?? (() => new Date()))(), scope.timezone);
    const { calls } = await deps.select(prompt, today);
    const [call] = calls;
    if (!call) return { kind: "clarify" as const };
    if (calls.length !== 1 || call.name !== "get_schedule")
      throw new Error("Invalid schedule tool selection");
    const args: unknown = JSON.parse(call.arguments);
    const { date } = BookingDaySchema.strict().parse(args);
    const day = await deps.day(scope.accountId, scope.professionalId, date);

    return {
      kind: "schedule" as const,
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
