import type { WhatsAppReminderPort } from "../modules/booking-reminder/booking-reminder.service";
import type { RecordWhatsAppMessage } from "./whatsapp-message-log";
import { UnconfirmedSendError } from "./unconfirmed-send-error";
import { logWhatsAppFetch } from "./whatsapp-message-log";

/** Meta's numeric error code from a refusal body; null when there is none. */
export const metaErrorCode = async (
  response: Response,
): Promise<number | null> => {
  try {
    const body = (await response.json()) as { error?: { code?: unknown } };
    return typeof body.error?.code === "number" ? body.error.code : null;
  } catch {
    return null;
  }
};

export const WHATSAPP_REMINDER_TEMPLATE = "booking_reminder_v2";
const template = WHATSAPP_REMINDER_TEMPLATE;

/**
 * Meta Graph adapter for the day-before reminder: the `booking_reminder_v2`
 * utility template (`es_AR`), with client, service, date, time, professional,
 * place and help phone body parameters, and a URL button `/reserva/{{1}}`. Throws on
 * any failure; the message carries the HTTP status and Meta's error code
 * (template not approved and a bad number are both HTTP 400), never the phone
 * nor Meta's free-text message. A fetch that throws (timeout, abort, dropped
 * connection) is `UnconfirmedSendError`.
 */
export const createWhatsAppReminderSender = (deps: {
  phoneNumberId?: string;
  accessToken?: string;
  production: boolean;
  fetch?: typeof fetch;
  record?: RecordWhatsAppMessage;
}): WhatsAppReminderPort => ({
  send: async (phone, reminder, context) => {
    if (!deps.phoneNumberId || !deps.accessToken) {
      if (deps.production) throw new Error("WhatsApp credentials are missing");
      console.info("WhatsApp reminder (development only)");
      return;
    }
    const send = logWhatsAppFetch(
      {
        record: deps.record,
        phone,
        ...context,
        template,
        category: "utility",
        httpFailure: "definite",
      },
      deps.fetch ?? fetch,
    );
    const { response, outcome } = await send(
      `https://graph.facebook.com/v25.0/${deps.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${deps.accessToken}`,
          "Content-Type": "application/json",
        },
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: phone,
          type: "template",
          template: {
            name: template,
            language: { code: "es_AR" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: reminder.clientName },
                  { type: "text", text: reminder.serviceName },
                  { type: "text", text: reminder.date },
                  { type: "text", text: reminder.time },
                  { type: "text", text: reminder.professionalName },
                  { type: "text", text: reminder.place },
                  { type: "text", text: reminder.helpPhone },
                ],
              },
              {
                type: "button",
                sub_type: "url",
                index: "0",
                parameters: [{ type: "text", text: reminder.token }],
              },
            ],
          },
        }),
      },
    ).catch((error: unknown) => {
      // Only Meta's answer proves a refusal: a thrown fetch (timeout, abort, a
      // connection cut after the POST) may have delivered it, so the claim stays.
      const named =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      throw new UnconfirmedSendError(
        "WhatsApp reminder",
        named ? error.name : "connection error",
      );
    });
    if (outcome === "sent") return;
    const code = await metaErrorCode(response);
    throw new Error(
      `WhatsApp reminder failed: HTTP ${response.status}` +
        (code === null ? "" : ` (Meta code ${code})`),
    );
  },
});

export const whatsAppReminderSender = (record?: RecordWhatsAppMessage) =>
  createWhatsAppReminderSender({
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
    production: process.env.NODE_ENV === "production",
    record,
  });
