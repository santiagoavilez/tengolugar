import OpenAI from "openai";

import type { LlmConfig } from "./llm-env";

export const LLM_TIMEOUT_MS = 8_000;

export function createLlmClient(config: LlmConfig) {
  return new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.baseURL,
    adminAPIKey: null,
    organization: null,
    project: null,
    // Explicit auth must also win over the SDK's OPENAI_CUSTOM_HEADERS.
    defaultHeaders: { Authorization: `Bearer ${config.apiKey}` },
    maxRetries: 0,
    timeout: LLM_TIMEOUT_MS,
    fetchOptions: { redirect: "error" },
    logLevel: "off",
  });
}
