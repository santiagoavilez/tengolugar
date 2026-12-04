import "server-only";

import { createOpenAISelector } from "@acme/api";
import { getLlmConfig } from "@acme/api/llm-env";

import { env, envValidationSkipped } from "~/env";

export const selectAgendaSchedule =
  !envValidationSkipped &&
  env.NODE_ENV === "development" &&
  !env.VERCEL &&
  !env.VERCEL_ENV &&
  env.AGENDA_COPILOT_ENABLED
    ? createOpenAISelector(getLlmConfig(env))
    : undefined;
