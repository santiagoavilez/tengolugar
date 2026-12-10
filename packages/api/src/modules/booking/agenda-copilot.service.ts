import { TRPCError } from "@trpc/server";

import type {
  AgendaCopilotResult,
  ScheduleModelUsage,
  SelectSchedule,
} from "./agenda-copilot";
import { createAgendaCopilot, OFF_TOPIC } from "./agenda-copilot";

const unavailable = () =>
  new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message: "No se pudo consultar el asistente.",
  });

type Copilot = Parameters<typeof createAgendaCopilot>[0];

/** What the professional got back: "clarify" and "off_topic" are requests the copilot did not resolve. */
export type CopilotOutcome =
  AgendaCopilotResult["kind"] | "off_topic" | "failed";

interface UsagePort {
  record: (
    entry: ScheduleModelUsage & { accountId: string; outcome: CopilotOutcome },
  ) => Promise<void>;
  /** Metered calls of the account in [from, to). */
  countCalls: (accountId: string, from: Date, to: Date) => Promise<number>;
}

/** Model calls per account and UTC month (the month /admin shows). */
export const COPILOT_MONTHLY_CAP = 200;

/** Metering is best effort: the answer never waits longer than this for it. */
const RECORD_TIMEOUT_MS = 1_000;

/** The error class and database code only: a Drizzle message carries the query params. */
const errorKind = (error: unknown) => {
  if (!(error instanceof Error)) return typeof error;
  const cause = error.cause as { code?: unknown } | undefined;
  const code =
    (error as { code?: unknown }).code ??
    (typeof cause === "object" ? cause.code : undefined);
  return typeof code === "string" ? `${error.name} ${code}` : error.name;
};

const recordUsage = async (
  usagePort: UsagePort,
  entry: Parameters<UsagePort["record"]>[0],
) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      usagePort.record(entry),
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(new DOMException("Usage write timed out", "TimeoutError")),
          RECORD_TIMEOUT_MS,
        );
      }),
    ]);
  } catch (error) {
    console.error(
      "Agenda copilot: could not record model usage",
      errorKind(error),
    );
  } finally {
    clearTimeout(timer);
  }
};

export const createAgendaCopilotService = (deps: {
  /** Undefined while the copilot is off. */
  selector: () => SelectSchedule | undefined;
  accounts: { timezoneOf: (accountId: string) => Promise<string | undefined> };
  rateLimit: (userId: string) => Promise<void>;
  usage: UsagePort;
  day: Copilot["day"];
  services: Copilot["services"];
  now?: Copilot["now"];
}) =>
  async function ask(
    caller: { accountId: string; professionalId: string; userId: string },
    prompt: string,
  ) {
    let select: SelectSchedule | undefined;
    try {
      select = deps.selector();
    } catch {
      // Enabled but misconfigured (for example a missing key): log it without the cause.
      console.error(
        "Agenda copilot is misconfigured: check the LLM_* settings",
      );
      throw unavailable();
    }
    if (!select) throw new TRPCError({ code: "NOT_FOUND" });
    const timezone = await deps.accounts.timezoneOf(caller.accountId);
    if (!timezone) throw new TRPCError({ code: "NOT_FOUND" });
    await deps.rateLimit(caller.userId);
    const current = (deps.now ?? (() => new Date()))();
    const month = Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1);
    const calls = await deps.usage.countCalls(
      caller.accountId,
      new Date(month),
      new Date(new Date(month).setUTCMonth(current.getUTCMonth() + 1)),
    );
    if (calls >= COPILOT_MONTHLY_CAP)
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: `Llegaste a las ${COPILOT_MONTHLY_CAP} consultas del asistente de este mes. Se renuevan el 1.° del mes que viene.`,
      });

    // Only a completed model call is metered: an off-topic request turned down locally costs nothing.
    let usage: ScheduleModelUsage | undefined;
    const metered: SelectSchedule = async (...args) => {
      const selection = await select(...args);
      usage = selection.usage;
      return selection;
    };
    const record = (outcome: CopilotOutcome) =>
      usage &&
      recordUsage(deps.usage, {
        accountId: caller.accountId,
        ...usage,
        outcome,
      });

    let result: AgendaCopilotResult;
    try {
      result = await createAgendaCopilot({
        select: metered,
        day: deps.day,
        services: deps.services,
        now: deps.now,
      })(
        {
          accountId: caller.accountId,
          professionalId: caller.professionalId,
          timezone,
        },
        prompt,
      );
    } catch {
      await record("failed");
      // Provider errors may contain the request. Do not forward the cause.
      throw unavailable();
    }
    await record(result === OFF_TOPIC ? "off_topic" : result.kind);
    return result;
  };
