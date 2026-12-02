import type { WhatsAppMessage } from "@acme/db";

type Message = Required<
  Omit<typeof WhatsAppMessage.$inferInsert, "id" | "createdAt">
>;
export type RecordWhatsAppMessage = (entry: Message) => Promise<void>;

export interface WhatsAppBookingContext {
  accountId: string;
  bookingId: string;
}

// Configured Meta list rates for Argentina, without card taxes. Update here when rates change.
const ESTIMATED_COST_USD = {
  authentication: "0.0299",
  utility: "0.0299",
} satisfies Record<Message["category"], string>;
const RECORD_TIMEOUT_MS = 500;

function classifyMetaResponse(
  response: Response,
  httpFailure: "definite" | "possibly-accepted",
): Message["outcome"] {
  if (response.ok) return "sent";
  const { status } = response;
  return httpFailure === "possibly-accepted" &&
    (status === 408 || (status >= 500 && status < 600))
    ? "unconfirmed"
    : "failed";
}

async function readWamid(response: Response) {
  try {
    const body = (await response.json()) as {
      messages?: { id?: unknown }[];
    } | null;
    const id = body?.messages?.[0]?.id;
    return typeof id === "string" ? id : null;
  } catch {
    return null;
  }
}

export function logWhatsAppFetch(
  {
    record,
    phone,
    accountId = null,
    bookingId = null,
    category,
    template,
    httpFailure,
  }: {
    record?: RecordWhatsAppMessage;
    phone: string;
    accountId?: string | null;
    bookingId?: string | null;
    category: Message["category"];
    template: string;
    httpFailure: "definite" | "possibly-accepted";
  },
  send: typeof fetch,
) {
  const log = async (outcome: Message["outcome"], response?: Response) => {
    if (!record) return;
    const wamid =
      outcome === "sent" && response ? await readWamid(response) : null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // Await healthy writes before the serverless request ends, but never
      // hold up the send for a slow DB. A timed-out insert may finish later.
      await Promise.race([
        record({
          accountId,
          bookingId,
          category,
          template,
          outcome,
          wamid,
          phoneLast3: phone.replace(/\D/g, "").slice(-3),
          estimatedCostUsd: ESTIMATED_COST_USD[category],
        }),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("WhatsApp message log insert timed out")),
            RECORD_TIMEOUT_MS,
          );
        }),
      ]);
    } catch {
      // Query errors can carry parameters; never log the exception.
      console.error("WhatsApp message log insert failed");
    } finally {
      clearTimeout(timer);
    }
  };

  return async (...args: Parameters<typeof fetch>) => {
    let response: Response;
    try {
      response = await send(...args);
    } catch (error) {
      await log("unconfirmed");
      throw error;
    }
    const outcome = classifyMetaResponse(response, httpFailure);
    await log(outcome, response);
    return { response, outcome };
  };
}
