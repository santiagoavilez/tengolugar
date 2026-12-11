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

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
// Seven or more digits, however they are separated: "(11) 5555.1234".
const PHONE = /\+?\(?\d(?:[\s.()-]*\d){6,}/g;
// The only argument fields kept as written; any other text is masked.
const READABLE_FIELDS = new Set(["date", "time"]);

/**
 * Keeps only known words: anything else (a client name, a typo) becomes a
 * pseudonym stable within this trace and unlinkable across traces.
 */
export function maskTrace(input: TraceInput) {
  const known = new Set([
    ...NOT_A_CLIENT,
    ...wordsOf(LOOKUP_WORDS),
    ...input.serviceNames.flatMap(wordsOf),
  ]);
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
  const maskArguments = (json: string) => {
    try {
      return JSON.stringify(
        JSON.parse(json, (key, value: unknown) =>
          typeof value === "string" && !READABLE_FIELDS.has(key)
            ? maskText(value)
            : value,
        ),
      );
    } catch {
      // Unparseable arguments could carry anything raw.
      return null;
    }
  };

  return {
    prompt: maskText(input.prompt),
    calls: input.calls.map((call) => ({
      name: call.name,
      arguments: maskArguments(call.arguments),
    })),
  };
}
