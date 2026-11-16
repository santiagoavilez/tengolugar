import { afterEach, expect, it, vi } from "vitest";

import { createWhatsAppReminderSender } from "../whatsapp-reminder-sender";

afterEach(() => vi.restoreAllMocks());

const reminder = {
  clientName: "Ana",
  time: "10:00",
  professionalName: "Juan",
  token: "tok_wa",
};

it("sends the es_AR booking_reminder template with its body and link button", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response("{}", { status: 200 }));
  const sender = createWhatsAppReminderSender({
    phoneNumberId: "12345",
    accessToken: "secret",
    production: true,
    fetch: fetcher,
  });

  await sender.send("5492984123456", reminder);

  expect(fetcher).toHaveBeenCalledWith(
    "https://graph.facebook.com/v25.0/12345/messages",
    expect.objectContaining({
      method: "POST",
      signal: expect.any(AbortSignal),
      headers: {
        Authorization: "Bearer secret",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: "5492984123456",
        type: "template",
        template: {
          name: "booking_reminder",
          language: { code: "es_AR" },
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: "Ana" },
                { type: "text", text: "10:00" },
                { type: "text", text: "Juan" },
              ],
            },
            {
              type: "button",
              sub_type: "url",
              index: "0",
              parameters: [{ type: "text", text: "tok_wa" }],
            },
          ],
        },
      }),
    }),
  );
});

it("throws with the HTTP status when Meta refuses (e.g. template not approved)", async () => {
  const sender = createWhatsAppReminderSender({
    phoneNumberId: "12345",
    accessToken: "secret",
    production: true,
    fetch: vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("{}", { status: 400 })),
  });

  await expect(sender.send("5492984123456", reminder)).rejects.toThrow(
    "HTTP 400",
  );
});

it("without credentials: fails closed in production, never calls Meta in development", async () => {
  const fetcher = vi.fn<typeof fetch>();
  vi.spyOn(console, "info").mockImplementation(() => undefined);

  await expect(
    createWhatsAppReminderSender({ production: true, fetch: fetcher }).send(
      "5492984123456",
      reminder,
    ),
  ).rejects.toThrow("WhatsApp credentials are missing");
  await createWhatsAppReminderSender({
    production: false,
    fetch: fetcher,
  }).send("5492984123456", reminder);

  expect(fetcher).not.toHaveBeenCalled();
});
