import { z } from "zod";

/** A variable left blank (an empty dotenv or dashboard entry) counts as not set. */
export const blankAsUndefined = (value: unknown) =>
  value === "" ? undefined : value;

export const llmEnv = z.object({
  LLM_API_KEY: z.preprocess(blankAsUndefined, z.string().trim().min(1)),
  LLM_BASE_URL: z.preprocess(
    blankAsUndefined,
    z
      .string()
      .trim()
      .url()
      .regex(/^https?:\/\//i)
      .default("https://api.openai.com/v1"),
  ),
  LLM_MODEL: z.preprocess(
    blankAsUndefined,
    z.string().trim().min(1).default("gpt-6-luna"),
  ),
  LLM_REASONING_EFFORT: z.preprocess(
    blankAsUndefined,
    z.enum(["none", "low", "medium", "high"]).default("none"),
  ),
  // Unset: 2,000 tokens, or 4,000 with reasoning (see agenda-copilot-openai.ts).
  LLM_MAX_OUTPUT_TOKENS: z.preprocess(
    blankAsUndefined,
    z.coerce.number().int().positive().optional(),
  ),
});

const amount = (fallback: number) =>
  z.preprocess(
    blankAsUndefined,
    z.coerce.number().nonnegative().default(fallback),
  );

/** Prices (USD per 1M tokens of `LLM_MODEL`) and spend limits of the copilot. */
export const copilotLimitsEnv = z.object({
  LLM_PRICE_INPUT_PER_MTOK: amount(0.1),
  LLM_PRICE_CACHED_INPUT_PER_MTOK: amount(0.01),
  LLM_PRICE_OUTPUT_PER_MTOK: amount(0.5),
  COPILOT_DAILY_CALLS: z.preprocess(
    blankAsUndefined,
    z.coerce.number().int().nonnegative().default(50),
  ),
  COPILOT_MONTHLY_BUDGET_USD: amount(20),
});

export function getLlmConfig(env: z.output<typeof llmEnv>) {
  return {
    apiKey: env.LLM_API_KEY,
    baseURL: env.LLM_BASE_URL,
    model: env.LLM_MODEL,
    reasoningEffort: env.LLM_REASONING_EFFORT,
    maxOutputTokens: env.LLM_MAX_OUTPUT_TOKENS,
  };
}

export type LlmConfig = ReturnType<typeof getLlmConfig>;
