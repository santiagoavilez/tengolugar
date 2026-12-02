import type { WhatsAppCancellationPort } from "../modules/booking/booking.service";
import type { RecordWhatsAppMessage } from "./whatsapp-message-log";
import { UnconfirmedSendError } from "./unconfirmed-send-error";
import { logWhatsAppFetch } from "./whatsapp-message-log";
import { metaErrorCode } from "./whatsapp-reminder-sender";

class WhatsAppCancellationUnconfirmedError extends UnconfirmedSendError {
  constructor(reason: string) {
    super("WhatsApp reminder", reason);
    this.message = `WhatsApp cancellation delivery unconfirmed: ${reason}`;
  }
}

const template = "booking_cancelled";

export const createWhatsAppCancellationSender = (deps: {
  phoneNumberId?: string;
  accessToken?: string;
  production: boolean;
  fetch?: typeof fetch;
  record?: RecordWhatsAppMessage;
}): WhatsAppCancellationPort => ({
  async send(phone, notice, context) {
    if (!deps.phoneNumberId || !deps.accessToken) {
      if (deps.production) throw new Error("WhatsApp credentials are missing");
      console.info("WhatsApp cancellation (development only)");
      return false;
    }
    const send = logWhatsAppFetch(
      {
        record: deps.record,
        phone,
        ...context,
        template,
        category: "utility",
        httpFailure: "possibly-accepted",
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
                  notice.name,
                  notice.date,
                  notice.time,
                  notice.reason,
                ].map((text) => ({ type: "text", text })),
              },
              {
                type: "button",
                sub_type: "url",
                index: "0",
                parameters: [{ type: "text", text: notice.slug }],
              },
            ],
          },
        }),
      },
    ).catch((error: unknown) => {
      const named =
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError");
      throw new WhatsAppCancellationUnconfirmedError(
        named ? error.name : "connection error",
      );
    });
    if (outcome === "sent") return true;
    if (outcome === "unconfirmed")
      throw new WhatsAppCancellationUnconfirmedError(`HTTP ${response.status}`);
    const code = await metaErrorCode(response);
    throw new Error(
      `WhatsApp cancellation failed: HTTP ${response.status}` +
        (code === null ? "" : ` (Meta code ${code})`),
    );
  },
});
