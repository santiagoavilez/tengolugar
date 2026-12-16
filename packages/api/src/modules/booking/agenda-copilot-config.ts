import type { SelectSchedule } from "./agenda-copilot";
import type { CopilotLimits } from "./agenda-copilot.service";
import { copilotLimitsEnv, getLlmConfig, llmEnv } from "../../ai/llm-env";
import { createOpenAISelector } from "./agenda-copilot-openai";

type Env = Partial<Record<string, string | undefined>>;

// Any env shape: the web app's parsed env also holds numbers.
export const isAgendaCopilotEnabled = (env: Partial<Record<string, unknown>>) =>
  env.AGENDA_COPILOT_ENABLED === "true";

/** Traces stay off until a secret keys their client pseudonyms. */
export const traceSecret = (env: Env) =>
  env.COPILOT_TRACE_SECRET?.trim() ? env.COPILOT_TRACE_SECRET : undefined;

let selector: SelectSchedule | undefined;

/** Built on first use, so a disabled copilot never needs the LLM settings. */
export const configuredAgendaSelector = (): SelectSchedule | undefined => {
  if (!isAgendaCopilotEnabled(process.env)) return undefined;
  return (selector ??= createOpenAISelector(
    getLlmConfig(llmEnv.parse(process.env)),
  ));
};

/** Throws on an invalid value; the web app's env validation fails the build first. */
export const copilotLimits = (env: Env): CopilotLimits => {
  const parsed = copilotLimitsEnv.parse(env);
  return {
    prices: {
      input: parsed.LLM_PRICE_INPUT_PER_MTOK,
      cachedInput: parsed.LLM_PRICE_CACHED_INPUT_PER_MTOK,
      output: parsed.LLM_PRICE_OUTPUT_PER_MTOK,
    },
    dailyCalls: parsed.COPILOT_DAILY_CALLS,
    monthlyBudgetUsd: parsed.COPILOT_MONTHLY_BUDGET_USD,
  };
};
