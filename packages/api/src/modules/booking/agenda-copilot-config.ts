import type { SelectSchedule } from "./agenda-copilot";
import { getLlmConfig, llmEnv } from "../../ai/llm-env";
import { createOpenAISelector } from "./agenda-copilot-openai";

type Env = Partial<Record<string, string | undefined>>;

export const isAgendaCopilotEnabled = (env: Env) =>
  env.AGENDA_COPILOT_ENABLED === "true";

let selector: SelectSchedule | undefined;

/** Built on first use, so a disabled copilot never needs the LLM settings. */
export const configuredAgendaSelector = (): SelectSchedule | undefined => {
  if (!isAgendaCopilotEnabled(process.env)) return undefined;
  return (selector ??= createOpenAISelector(
    getLlmConfig(llmEnv.parse(process.env)),
  ));
};
