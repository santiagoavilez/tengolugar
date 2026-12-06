import type { SelectSchedule } from "./agenda-copilot";
import { getLlmConfig, llmEnv } from "../../ai/llm-env";
import { createOpenAISelector } from "./agenda-copilot-openai";

type Env = Partial<Record<string, string | undefined>>;

/** Local preview only: never on Vercel or in production (CI runs with NODE_ENV test or production). */
export const isAgendaCopilotEnabled = (env: Env) =>
  env.NODE_ENV === "development" &&
  !env.VERCEL &&
  !env.VERCEL_ENV &&
  env.AGENDA_COPILOT_ENABLED === "true";

let selector: SelectSchedule | undefined;

/** Built on first use, so an app that never enables the preview never needs the LLM settings. */
export const configuredAgendaSelector = (): SelectSchedule | undefined => {
  if (!isAgendaCopilotEnabled(process.env)) return undefined;
  return (selector ??= createOpenAISelector(
    getLlmConfig(llmEnv.parse(process.env)),
  ));
};
