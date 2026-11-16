import type { WhatsAppReminderPort } from "../modules/booking-reminder/booking-reminder.service";

/**
 * Meta Graph adapter for the day-before reminder: the `booking_reminder`
 * utility template (`es_AR`), body "Hola {{1}}, te recordamos tu turno de
 * mañana a las {{2}} con {{3}}…" and a URL button `/reserva/{{1}}`. Throws on
 * any failure; the message carries only the HTTP status, never the phone.
 */
export const createWhatsAppReminderSender = (deps: {
  phoneNumberId?: string;
  accessToken?: string;
  production: boolean;
  fetch?: typeof fetch;
}): WhatsAppReminderPort => ({
  send: async (phone, reminder) => {
    if (!deps.phoneNumberId || !deps.accessToken) {
      if (deps.production) throw new Error("WhatsApp credentials are missing");
      console.info("WhatsApp reminder (development only)", phone, reminder);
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
            name: "booking_reminder",
            language: { code: "es_AR" },
            components: [
              {
                type: "body",
                parameters: [
                  { type: "text", text: reminder.clientName },
                  { type: "text", text: reminder.time },
                  { type: "text", text: reminder.professionalName },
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
    );
    if (!response.ok)
      throw new Error(`WhatsApp reminder failed: HTTP ${response.status}`);
  },
});

export const whatsAppReminderSender = () =>
  createWhatsAppReminderSender({
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN,
    production: process.env.NODE_ENV === "production",
  });
