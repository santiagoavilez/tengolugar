import type { SelectSchedule } from "./agenda-copilot";
import { getLlmConfig, llmEnv } from "../../ai/llm-env";
import { createOpenAISelector } from "./agenda-copilot-openai";

type Env = Partial<Record<string, string | undefined>>;

export const isAgendaCopilotEnabled = (env: Env) =>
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
