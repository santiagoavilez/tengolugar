import type { WhatsAppCancellationPort } from "../modules/booking/booking.service";
import { UnconfirmedSendError } from "./unconfirmed-send-error";
import { metaErrorCode } from "./whatsapp-reminder-sender";

class WhatsAppCancellationUnconfirmedError extends UnconfirmedSendError {
  constructor(reason: string) {
    super("WhatsApp reminder", reason);
    this.message = `WhatsApp cancellation delivery unconfirmed: ${reason}`;
  }
}

export const createWhatsAppCancellationSender = (deps: {
  phoneNumberId?: string;
  accessToken?: string;
  production: boolean;
  fetch?: typeof fetch;
}): WhatsAppCancellationPort => ({
  async send(phone, notice) {
    if (!deps.phoneNumberId || !deps.accessToken) {
      if (deps.production) throw new Error("WhatsApp credentials are missing");
      console.info("WhatsApp cancellation (development only)");
      return false;
    }
    const response = await (deps.fetch ?? fetch)(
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
            name: "booking_cancelled",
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
    if (response.ok) return true;
    // A gateway failure is not evidence that the message was never accepted.
    if (response.status >= 500 || response.status === 408)
      throw new WhatsAppCancellationUnconfirmedError(`HTTP ${response.status}`);
    const code = await metaErrorCode(response);
    throw new Error(
      `WhatsApp cancellation failed: HTTP ${response.status}` +
        (code === null ? "" : ` (Meta code ${code})`),
    );
  },
});
