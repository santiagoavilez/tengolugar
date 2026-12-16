import type { ScheduleModelUsage } from "./agenda-copilot";

/** USD per million tokens of the configured model. */
export interface TokenPrices {
  input: number;
  cachedInput: number;
  output: number;
}

/**
 * Cost of one completion. Cached tokens are part of the prompt tokens and
 * reasoning tokens part of the completion tokens (OpenAI usage), so each token
 * is priced once. A missing count is zero.
 */
export const copilotCostUsd = (
  usage: Pick<
    ScheduleModelUsage,
    "promptTokens" | "cachedPromptTokens" | "completionTokens"
  >,
  prices: TokenPrices,
) => {
  const input = usage.promptTokens ?? 0;
  const cached = Math.min(usage.cachedPromptTokens ?? 0, input);
  const output = usage.completionTokens ?? 0;
  return (
    ((input - cached) * prices.input +
      cached * prices.cachedInput +
      output * prices.output) /
    1_000_000
  );
};
