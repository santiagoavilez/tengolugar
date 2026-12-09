import { TRPCError } from "@trpc/server";

import type { ScheduleModelUsage, SelectSchedule } from "./agenda-copilot";
import { createAgendaCopilot } from "./agenda-copilot";

const unavailable = () =>
  new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message: "No se pudo consultar el asistente.",
  });

type Copilot = Parameters<typeof createAgendaCopilot>[0];

interface UsagePort {
  record: (entry: ScheduleModelUsage & { accountId: string }) => Promise<void>;
}

const meterSelection =
  (
    select: SelectSchedule,
    usagePort: UsagePort,
    accountId: string,
  ): SelectSchedule =>
  async (prompt, today) => {
    const selection = await select(prompt, today);
    const usage = selection.usage;
    if (usage) {
      try {
        await usagePort.record({
          accountId,
          model: usage.model,
          promptTokens: usage.promptTokens,
          cachedPromptTokens: usage.cachedPromptTokens,
          completionTokens: usage.completionTokens,
        });
      } catch {
        console.error("Agenda copilot: could not record model usage");
      }
    }
    return selection;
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

    try {
      return await createAgendaCopilot({
        select: meterSelection(select, deps.usage, caller.accountId),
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
      // Provider errors may contain the request. Do not forward the cause.
      throw unavailable();
    }
  };
