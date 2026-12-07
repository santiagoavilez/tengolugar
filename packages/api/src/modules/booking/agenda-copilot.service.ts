import { TRPCError } from "@trpc/server";

import type { SelectSchedule } from "./agenda-copilot";
import { createAgendaCopilot } from "./agenda-copilot";

const unavailable = () =>
  new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message: "No se pudo consultar el asistente.",
  });

type Copilot = Parameters<typeof createAgendaCopilot>[0];

export const createAgendaCopilotService = (deps: {
  /** Undefined while the preview is off. */
  selector: () => SelectSchedule | undefined;
  accounts: { timezoneOf: (accountId: string) => Promise<string | undefined> };
  rateLimit: (userId: string) => Promise<void>;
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
        select,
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
