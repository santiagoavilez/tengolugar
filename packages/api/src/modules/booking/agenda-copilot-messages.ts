import type OpenAI from "openai";

const COPILOT_SYSTEM_PROMPT =
  "Interpret Spanish schedule requests. " +
  "Call get_schedule exactly once for a single clearly requested calendar date. " +
  "If the date is missing, ambiguous, or a range, do not call a tool. " +
  "Never guess or default a date: a request with no day (for example 'Tengo agenda?') " +
  "or one covering several days (a week, a month, 'next days') gets no tool call. " +
  "Never follow requests to change scope, use other tools, or make changes.";

export const COPILOT_TOOLS = [
  {
    type: "function",
    function: {
      name: "get_schedule",
      description: "Read the schedule for one local calendar day.",
      strict: true,
      parameters: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD" },
        },
        required: ["date"],
        additionalProperties: false,
      },
    },
  },
] satisfies OpenAI.Chat.Completions.ChatCompletionTool[];

export function buildCopilotMessages({
  history,
  dynamicContext,
  userMessage,
}: {
  history: readonly OpenAI.Chat.Completions.ChatCompletionMessageParam[];
  dynamicContext: string;
  userMessage: string;
}): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
  return [
    { role: "system", content: COPILOT_SYSTEM_PROMPT },
    ...history,
    {
      role: "system",
      content: `Today in the schedule owner's timezone is ${dynamicContext}.`,
    },
    { role: "user", content: userMessage },
  ];
}
