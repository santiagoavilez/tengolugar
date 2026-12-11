import { createHmac } from "node:crypto";

import { NOT_A_CLIENT, wordsOf } from "./agenda-copilot-proposal";

// Schedule-lookup words on top of the booking and day-log vocabulary.
const LOOKUP_WORDS =
  "como tengo tenes tiene hay que cual cuales cuantos cuantas libre libres " +
  "ocupado ocupada mi mis agenda dia esta estoy quien quienes ver mostrame decime " +
  "telefono email";

/** Inputs of one trace: the professional's request and the model's tool calls. */
export interface TraceInput {
  secret: string;
  usageId: string;
  prompt: string;
  calls: { name: string; arguments: string }[];
  serviceNames: string[];
}

/** How long a trace is kept: the cron purges older ones, the export reads this window. */
export const TRACE_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
// Seven or more digits, however they are separated: "(11) 5555.1234", "11–5555–1234".
const PHONE = /\+?\(?\d(?:[\s.()/\p{Pd}−]*\d){6,}/gu;
// Date and time arguments are kept only when they are exactly that.
const READABLE = {
  date: /^\d{4}-\d{2}-\d{2}$/,
  time: /^\d{2}:\d{2}$/,
} as Record<string, RegExp | undefined>;
// What the tools define (COPILOT_TOOLS); anything else the model invents is masked.
const TOOL_NAMES = new Set([
  "get_schedule",
  "propose_appointment",
  "propose_day_log",
]);
const FIELD_NAMES = new Set([
  "clientName",
  "date",
  "time",
  "serviceName",
  "entries",
]);

const parse = (json: string): unknown => {
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
};

// Every clientName value in the parsed arguments.
const clientNames = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(clientNames);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, field]) =>
    key === "clientName" && typeof field === "string"
      ? [field]
      : clientNames(field),
  );
};

/**
 * Keeps only known words: anything else (a client name, a typo) becomes a
 * pseudonym stable within this trace and unlinkable across traces. A word the
 * model used as a client name is masked even when it is an agenda word
 * ("Domingo").
 */
export function maskTrace(input: TraceInput) {
  const parsed = input.calls.map((call) => parse(call.arguments));
  const names = new Set(parsed.flatMap(clientNames).flatMap(wordsOf));
  const known = new Set(
    [
      ...NOT_A_CLIENT,
      ...wordsOf(LOOKUP_WORDS),
      ...input.serviceNames.flatMap(wordsOf),
    ].filter((word) => !names.has(word)),
  );
  const pseudonym = (word: string) =>
    `Cliente_${createHmac("sha256", input.secret)
      .update(`${input.usageId}:${word}`)
      .digest("hex")
      .slice(0, 6)}`;
  const maskText = (text: string) =>
    text
      .replace(EMAIL, "[email]")
      .replace(PHONE, "[telefono]")
      .replace(/\p{L}+/gu, (word) => {
        const [normalized = ""] = wordsOf(word);
        return known.has(normalized) ? word : pseudonym(normalized);
      });
  const maskValue = (value: unknown, key: string): unknown => {
    if (typeof value === "string")
      return READABLE[key]?.test(value) ? value : maskText(value);
    if (Array.isArray(value)) return value.map((item) => maskValue(item, key));
    if (typeof value === "object" && value !== null)
      return Object.fromEntries(
        Object.entries(value).map(([field, item]) => [
          FIELD_NAMES.has(field) ? field : maskText(field),
          maskValue(item, field),
        ]),
      );
    // No tool takes a number: one here could be a phone.
    return typeof value === "number" ? null : value;
  };

  return {
    prompt: maskText(input.prompt),
    calls: input.calls.map((call, index) => ({
      name: TOOL_NAMES.has(call.name) ? call.name : "[desconocida]",
      // Unparseable arguments could carry anything raw.
      arguments:
        parsed[index] === undefined
          ? null
          : JSON.stringify(maskValue(parsed[index], "")),
    })),
  };
}
