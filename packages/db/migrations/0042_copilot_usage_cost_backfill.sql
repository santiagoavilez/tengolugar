-- Price the rows written before cost_usd existed, so the global monthly budget
-- counts this month's earlier spend. Same formula as copilotCostUsd at the
-- default prices (USD per 1M tokens: input 0.10, cached input 0.01, output 0.50).
-- Re-run safe: only rows still without a cost are touched.
UPDATE "agenda_copilot_usage"
SET "cost_usd" = (
  (coalesce("prompt_tokens", 0) - least(coalesce("cached_prompt_tokens", 0), coalesce("prompt_tokens", 0))) * 0.10
  + least(coalesce("cached_prompt_tokens", 0), coalesce("prompt_tokens", 0)) * 0.01
  + coalesce("completion_tokens", 0) * 0.50
) / 1000000
WHERE "cost_usd" IS NULL;
