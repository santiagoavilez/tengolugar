import type { WhatsAppCodeSender } from "../modules/phone-verification/phone-verification.service";
import { DeliveryUnconfirmedError } from "../modules/phone-verification/phone-verification.service";
import { metaErrorCode } from "./whatsapp-reminder-sender";

export const createWhatsAppCodeSender = (deps: {
  phoneNumberId?: string;
  accessToken?: string;
  production: boolean;
  fetch?: typeof fetch;
}): WhatsAppCodeSender => ({
  sendCode: async (phone, code) => {
    let failure = "network error";
    try {
      if (!deps.phoneNumberId || !deps.accessToken) {
        if (deps.production) {
          failure = "missing credentials";
          throw new Error("WhatsApp credentials are missing");
        }
        console.info("WhatsApp booking code (development only)", phone, code);
        return;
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
              name: "booking_code",
              language: { code: "es_AR" },
              components: [
                { type: "body", parameters: [{ type: "text", text: code }] },
                {
                  type: "button",
                  sub_type: "url",
                  index: "0",
                  parameters: [{ type: "text", text: code }],
                },
              ],
            },
          }),
        },
      );
      if (!response.ok) {
        // Only the numeric code: Meta's message text is never logged.
        const metaCode = await metaErrorCode(response);
        failure =
          `HTTP ${response.status}` +
          (metaCode === null ? "" : ` (Meta code ${metaCode})`);
        throw new Error(`WhatsApp code delivery failed: ${failure}`);
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError")
        failure = "abort";
      if (error instanceof Error && error.name === "TimeoutError")
        failure = "timeout";
      // Only a provider answer proves a rejection; a thrown fetch does not.
      if (
        failure === "abort" ||
        failure === "timeout" ||
        failure === "network error"
      ) {
        console.error(
          `WhatsApp code delivery unconfirmed: ${failure}; phone=***${phone.slice(-3)}`,
        );
        throw new DeliveryUnconfirmedError(failure);
      }
      console.error(
        `WhatsApp code delivery failed: ${failure}; phone=***${phone.slice(-3)}`,
      );
      throw error;
    }
  },
});

export const whatsAppCodeSender = () =>
  createWhatsAppCodeSender({
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
    production: process.env.NODE_ENV === "production",
  });
