import { z } from "zod";

export const llmEnv = z.object({
  LLM_API_KEY: z.string().trim().min(1),
  LLM_BASE_URL: z
    .string()
    .trim()
    .url()
    .regex(/^https?:\/\//i)
    .default("https://api.openai.com/v1"),
  LLM_MODEL: z.string().trim().min(1).default("gpt-6-luna"),
  LLM_REASONING_EFFORT: z
    .enum(["none", "low", "medium", "high"])
    .default("none"),
});

export function getLlmConfig(env: z.output<typeof llmEnv>) {
  return {
    apiKey: env.LLM_API_KEY,
    baseURL: env.LLM_BASE_URL,
    model: env.LLM_MODEL,
    reasoningEffort: env.LLM_REASONING_EFFORT,
  };
}

export type LlmConfig = ReturnType<typeof getLlmConfig>;
