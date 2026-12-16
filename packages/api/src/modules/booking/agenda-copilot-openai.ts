import { z } from "zod";

import type { LlmConfig } from "../../ai/llm-env";
import type { ScheduleModelUsage, SelectSchedule } from "./agenda-copilot";
import { createLlmClient, LLM_TIMEOUT_MS } from "../../ai/llm-client";
import { ModelCallFailedError } from "./agenda-copilot";
import { buildCopilotMessages, COPILOT_TOOLS } from "./agenda-copilot-messages";

// Reasoning tokens count against the cap: a thinking model needs room left to
// emit the tool call, or the reply ends with finish_reason "length".
const maxOutputTokens = (config: LlmConfig) =>
  config.maxOutputTokens ?? (config.reasoningEffort === "none" ? 2_000 : 4_000);

const tokenCount = z.number().int().nonnegative().optional();
const usageSchema = z
  .object({
    prompt_tokens: tokenCount,
    prompt_tokens_details: z.object({ cached_tokens: tokenCount }).nullish(),
    completion_tokens: tokenCount,
    total_tokens: tokenCount,
  })
  .nullish();
// Read apart from the answer: a reply refused below (such as one cut at the
// output cap, finish_reason "length") was still billed.
const billed = z.object({ usage: usageSchema });
const reply = z.object({
  choices: z.tuple([
    z.object({
      finish_reason: z.enum(["stop", "tool_calls"]),
      message: z.object({
        content: z.string().nullish(),
        tool_calls: z
          .array(
            z.object({
              type: z.literal("function"),
              function: z.object({
                name: z.string(),
                // Room for 20 day-log rows that each repeat a long service name.
                arguments: z.string().max(6000),
              }),
            }),
          )
          .max(1)
          .optional(),
      }),
    }),
  ]),
  usage: usageSchema,
});

const modelUsage = (
  model: string,
  usage: z.output<typeof usageSchema>,
): ScheduleModelUsage => ({
  model,
  promptTokens: usage?.prompt_tokens ?? null,
  cachedPromptTokens: usage?.prompt_tokens_details?.cached_tokens ?? null,
  completionTokens: usage?.completion_tokens ?? null,
});

export function createOpenAISelector(config: LlmConfig): SelectSchedule {
  const client = createLlmClient(config);

  return async (prompt, today) => {
    const started = performance.now();
    let data: z.output<typeof reply> | undefined;
    let billedUsage: ScheduleModelUsage | undefined;
    try {
      const response: unknown = await client.chat.completions.create(
        {
          model: config.model,
          reasoning_effort: config.reasoningEffort,
          store: false,
          max_completion_tokens: maxOutputTokens(config),
          parallel_tool_calls: false,
          tools: COPILOT_TOOLS,
          messages: buildCopilotMessages({
            history: [],
            dynamicContext: today,
            userMessage: prompt,
          }),
        },
        { signal: AbortSignal.timeout(LLM_TIMEOUT_MS) },
      );
      const reported = billed.safeParse(response).data?.usage;
      if (reported) billedUsage = modelUsage(config.model, reported);
      data = reply.parse(response);
      const [choice] = data.choices;
      const usage = data.usage;
      return {
        calls: (choice.message.tool_calls ?? []).map((call) => call.function),
        offTopic: choice.message.content?.trim() === "OFF_TOPIC",
        tokens: usage?.total_tokens,
        usage: modelUsage(config.model, usage),
      };
    } catch {
      // The SDK error can contain the provider response and request contents.
      throw new ModelCallFailedError(billedUsage);
    } finally {
      logCompletion(config.model, started, data);
    }
  };
}

function logCompletion(
  model: string,
  started: number,
  data: z.output<typeof reply> | undefined,
) {
  const usage = data?.usage;
  console.info(
    JSON.stringify({
      event: "agenda_copilot.llm",
      model,
      usage: {
        prompt_tokens: usage?.prompt_tokens ?? null,
        prompt_tokens_details: {
          cached_tokens: usage?.prompt_tokens_details?.cached_tokens ?? null,
        },
        completion_tokens: usage?.completion_tokens ?? null,
      },
      tool_calls: data
        ? (data.choices[0].message.tool_calls?.length ?? 0)
        : null,
      latency_ms: Math.round(performance.now() - started),
    }),
  );
}
