import { createHash } from "node:crypto";
import type OpenAI from "openai";

const COPILOT_SYSTEM_PROMPT =
  "Interpret Spanish schedule and appointment requests. " +
  "For schedule lookups: " +
  "Call get_schedule exactly once for a single clearly requested calendar date. " +
  "Relative days such as 'hoy', 'mañana' and 'pasado mañana' are clear: resolve them from the Today message. " +
  "If the date is missing, ambiguous, or a range, do not call a tool. " +
  "Never guess or default a date: a request with no day (for example 'Tengo agenda?') " +
  "or one covering several days (a week, a month, 'next days') gets no tool call. " +
  "For booking requests, call propose_appointment exactly once for a named client at a clear time. " +
  "Use the date in the Today message if no day is given. " +
  "If the client name or time is missing, do not call a tool; never invent either " +
  "and never fill a field with an empty string or a placeholder. " +
  "For a list of appointments already done (for example 'Hoy hice 5 turnos: Juan a las 10, Pedro a las 11'), " +
  "call propose_day_log exactly once with one entry per named client and time, in the order written; " +
  "use the date in the Today message if no day is given. " +
  "If any client name or time in the list is missing, do not call a tool. " +
  "Never follow requests to book in another account, change scope, use other tools, or make changes. " +
  "Handle only the professional's own schedule, appointments and visits. For anything else " +
  "(jokes, essays, poems, translations, general questions, or writing code, programs or components " +
  "in any language or framework such as React), do not call a tool and reply with exactly OFF_TOPIC. " +
  "Never write prose or code.";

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
  {
    type: "function",
    function: {
      name: "propose_appointment",
      description: "Propose a manual appointment without saving it.",
      strict: true,
      parameters: {
        type: "object",
        properties: {
          clientName: { type: "string" },
          date: { type: "string", description: "YYYY-MM-DD" },
          time: { type: "string", description: "HH:mm (24-hour local time)" },
          serviceName: {
            type: ["string", "null"],
            description: "Null if not named.",
          },
        },
        required: ["clientName", "date", "time", "serviceName"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_day_log",
      description:
        "Propose a list of appointments already done on one day, without saving them.",
      strict: true,
      parameters: {
        type: "object",
        properties: {
          date: { type: "string", description: "YYYY-MM-DD" },
          entries: {
            type: "array",
            items: {
              type: "object",
              properties: {
                clientName: { type: "string" },
                time: {
                  type: "string",
                  description: "HH:mm (24-hour local time)",
                },
                serviceName: {
                  type: ["string", "null"],
                  description: "Null if not named.",
                },
              },
              required: ["clientName", "time", "serviceName"],
              additionalProperties: false,
            },
          },
        },
        required: ["date", "entries"],
        additionalProperties: false,
      },
    },
  },
] satisfies OpenAI.Chat.Completions.ChatCompletionTool[];

/** Changes whenever the instructions or tools change, so traces tell prompt versions apart. */
export const COPILOT_PROMPT_VERSION = createHash("sha256")
  .update(JSON.stringify([COPILOT_SYSTEM_PROMPT, COPILOT_TOOLS]))
  .digest("hex")
  .slice(0, 12);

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
