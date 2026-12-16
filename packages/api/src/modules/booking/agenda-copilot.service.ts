import { TRPCError } from "@trpc/server";

import type { Plan } from "@acme/db/access-rules";
import { COPILOT_CAP_MESSAGE } from "@acme/db";
import { PLAN_LIMITS } from "@acme/db/access-rules";

import type {
  AgendaCopilotResult,
  ScheduleModelUsage,
  SelectSchedule,
} from "./agenda-copilot";
import type { TokenPrices } from "./agenda-copilot-cost";
import type { TraceInput } from "./agenda-copilot-trace";
import {
  addDays,
  BILLING_TIMEZONE,
  localDate,
  localMidnight,
  monthWindow,
} from "../../lib/calendar-day";
import {
  createAgendaCopilot,
  ModelCallFailedError,
  OFF_TOPIC,
} from "./agenda-copilot";
import { copilotCostUsd } from "./agenda-copilot-cost";
import { COPILOT_PROMPT_VERSION } from "./agenda-copilot-messages";
import { maskTrace } from "./agenda-copilot-trace";

const unavailable = () =>
  new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message: "No se pudo consultar el asistente. La agenda sigue disponible.",
  });

/** Past the global monthly budget the copilot is off for everyone. */
const budgetSpent = () =>
  new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message:
      "El asistente no está disponible por el momento. La agenda sigue funcionando.",
  });

const DAILY_LIMIT_MESSAGE =
  "Llegaste al máximo de consultas al asistente por hoy. Mañana podés seguir.";

/** The local calendar day and month that hold `now`, as [from, to) instants. */
const billingWindows = (now: Date) => {
  const today = localDate(now, BILLING_TIMEZONE);
  return {
    day: [
      localMidnight(today, BILLING_TIMEZONE),
      localMidnight(addDays(today, 1), BILLING_TIMEZONE),
    ] as const,
    month: monthWindow(now, BILLING_TIMEZONE),
  };
};

export interface CopilotLimits {
  prices: TokenPrices;
  /** Calls per professional per day. */
  dailyCalls: number;
  /** USD of every account per month; past it the copilot is off. */
  monthlyBudgetUsd: number;
}

type Copilot = Parameters<typeof createAgendaCopilot>[0];

/** What the professional got back: "clarify" and "off_topic" are requests the copilot did not resolve. */
export type CopilotOutcome =
  AgendaCopilotResult["kind"] | "off_topic" | "failed";

/** What the professional did with a proposal or day log card. */
export type CopilotResolution =
  "confirmed" | "edited" | "cancelled" | "replaced";

interface UsagePort {
  record: (
    entry: ScheduleModelUsage & {
      id: string;
      accountId: string;
      professionalId: string;
      costUsd: number;
      outcome: CopilotOutcome;
      createdAt: Date;
      tracked: boolean;
    },
  ) => Promise<void>;
  /** Sets the resolution of the account's own row, once; anything else matches nothing. */
  resolve: (
    accountId: string,
    usageId: string,
    resolution: CopilotResolution,
  ) => Promise<void>;
  /** Metered calls of the professional in [from, to). */
  countCalls: (
    accountId: string,
    professionalId: string,
    from: Date,
    to: Date,
  ) => Promise<number>;
  /** USD the professional spent in [from, to). */
  costOf: (
    accountId: string,
    professionalId: string,
    from: Date,
    to: Date,
  ) => Promise<number>;
  /** USD of every account in [from, to). */
  totalCost: (from: Date, to: Date) => Promise<number>;
}

interface TracesPort {
  /** Keys the pseudonyms of client names. */
  secret: string;
  record: (
    entry: ReturnType<typeof maskTrace> & {
      id: string;
      accountId: string;
      promptVersion: string;
    },
  ) => Promise<void>;
}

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

/** Waits at most RECORD_TIMEOUT_MS for a best-effort write and logs its failure. */
const bestEffort = async (write: Promise<void>, failure: string) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      write,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new DOMException("Write timed out", "TimeoutError")),
          RECORD_TIMEOUT_MS,
        );
      }),
    ]);
  } catch (error) {
    console.error(failure, errorKind(error));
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
  /** Read per call, only while the copilot is on; throws on a malformed value. */
  limits: () => CopilotLimits;
  /** Undefined while traces are off (no secret configured). */
  traces?: TracesPort;
  day: Copilot["day"];
  services: Copilot["services"];
  now?: Copilot["now"];
}) => {
  async function ask(
    caller: {
      accountId: string;
      professionalId: string;
      userId: string;
      plan: Plan;
    },
    prompt: string,
  ) {
    let select: SelectSchedule | undefined;
    let limits: CopilotLimits | undefined;
    // Enabled but misconfigured: log which settings to check, without the cause.
    try {
      select = deps.selector();
    } catch {
      console.error(
        "Agenda copilot is misconfigured: check the LLM_* settings",
      );
      throw unavailable();
    }
    try {
      limits = select && deps.limits();
    } catch {
      console.error(
        "Agenda copilot limits are malformed: check the COPILOT_* and LLM_PRICE_* settings",
      );
      throw unavailable();
    }
    if (!select || !limits) throw new TRPCError({ code: "NOT_FOUND" });
    const timezone = await deps.accounts.timezoneOf(caller.accountId);
    if (!timezone) throw new TRPCError({ code: "NOT_FOUND" });
    const current = (deps.now ?? (() => new Date()))();
    const { day, month } = billingWindows(current);
    // First, so a refused request reads no cross-account aggregate.
    await deps.rateLimit(caller.userId);
    // Concurrent calls can each pass a check and overshoot a little: accepted.
    if ((await deps.usage.totalCost(...month)) >= limits.monthlyBudgetUsd) {
      console.error("Agenda copilot: the global monthly budget is spent");
      throw budgetSpent();
    }
    const { accountId, professionalId } = caller;
    if (
      (await deps.usage.countCalls(accountId, professionalId, ...day)) >=
      limits.dailyCalls
    )
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: DAILY_LIMIT_MESSAGE,
      });
    if (
      (await deps.usage.costOf(accountId, professionalId, ...month)) >=
      PLAN_LIMITS[caller.plan].copilotUsd
    )
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: COPILOT_CAP_MESSAGE,
      });

    // Only a completed model call is metered: an off-topic request turned down locally costs nothing.
    let usage: ScheduleModelUsage | undefined;
    let toolCalls: TraceInput["calls"] = [];
    const metered: SelectSchedule = async (...args) => {
      const selection = await select(...args).catch((error: unknown) => {
        if (error instanceof ModelCallFailedError) usage = error.usage;
        throw error;
      });
      usage = selection.usage;
      toolCalls = selection.calls;
      return selection;
    };
    // Kept to leave service names readable in the trace; read only for cards.
    let serviceNames: string[] = [];
    const services: Copilot["services"] = async (...args) => {
      const list = await deps.services(...args);
      serviceNames = list.map(({ name }) => name);
      return list;
    };
    // Chosen before the write, so the card carries it even when the write fails.
    const usageId = crypto.randomUUID();
    const record = async (outcome: CopilotOutcome) => {
      if (!usage) return;
      const { traces } = deps;
      await Promise.all([
        bestEffort(
          deps.usage.record({
            id: usageId,
            accountId: caller.accountId,
            professionalId: caller.professionalId,
            ...usage,
            costUsd: copilotCostUsd(usage, limits.prices),
            outcome,
            // The limits checked this instant: a call that ends after midnight
            // still counts in the day and month it was admitted in.
            createdAt: current,
            // This code returns usageId, so its cards can report how they ended.
            tracked: true,
          }),
          "Agenda copilot: could not record model usage",
        ),
        traces &&
          bestEffort(
            // Async, so a masking error is logged like a write error.
            (async () =>
              traces.record({
                id: usageId,
                accountId: caller.accountId,
                promptVersion: COPILOT_PROMPT_VERSION,
                ...maskTrace({
                  secret: traces.secret,
                  usageId,
                  prompt,
                  calls: toolCalls,
                  serviceNames,
                }),
              }))(),
            "Agenda copilot: could not record the trace",
          ),
      ]);
    };

    let result: AgendaCopilotResult;
    try {
      result = await createAgendaCopilot({
        select: metered,
        day: deps.day,
        services,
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
    // Only cards can be confirmed or discarded, so only they report back.
    // shortcut: a usage insert that outlives its one-second budget may land after
    // the card's resolution, which then updates nothing and the card stays
    // unresolved (the slow insert is already logged); reconcile early
    // resolutions if the logs show it happening.
    return usage && (result.kind === "proposal" || result.kind === "day_log")
      ? { ...result, usageId }
      : result;
  }

  const resolve = (
    accountId: string,
    usageId: string,
    resolution: CopilotResolution,
  ) => deps.usage.resolve(accountId, usageId, resolution);

  return { ask, resolve };
};
