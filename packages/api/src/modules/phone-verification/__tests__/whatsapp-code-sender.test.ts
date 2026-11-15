import { afterEach, expect, it, vi } from "vitest";

import { createWhatsAppCodeSender } from "../../../lib/whatsapp-code-sender";

afterEach(() => vi.restoreAllMocks());

it("sends the es_AR authentication template with body and copy-code button", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValue(new Response("{}", { status: 200 }));
  const sender = createWhatsAppCodeSender({
    phoneNumberId: "12345",
    accessToken: "secret",
    production: true,
    fetch: fetcher,
  });
  await sender.sendCode("5492984123456", "123456");
  expect(fetcher).toHaveBeenCalledWith(
    "https://graph.facebook.com/v25.0/12345/messages",
    expect.objectContaining({
      method: "POST",
      headers: {
        Authorization: "Bearer secret",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: "5492984123456",
        type: "template",
        template: {
          name: "booking_code",
          language: { code: "es_AR" },
          components: [
            { type: "body", parameters: [{ type: "text", text: "123456" }] },
            {
              type: "button",
              sub_type: "url",
              index: "0",
              parameters: [{ type: "text", text: "123456" }],
            },
          ],
        },
      }),
    }),
  );
});

it("rejects non-2xx responses without logging credentials", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const sender = createWhatsAppCodeSender({
    phoneNumberId: "12345",
    accessToken: "secret",
    production: true,
    fetch: vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("secret", { status: 400 })),
  });
  await expect(sender.sendCode("5492984123456", "123456")).rejects.toThrow();
  expect(log).not.toHaveBeenCalled();
});

it("fails closed without either production credential but logs codes in development", async () => {
  const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
  for (const credentials of [
    {},
    { phoneNumberId: "12345" },
    { accessToken: "secret" },
  ]) {
    await expect(
      createWhatsAppCodeSender({ ...credentials, production: true }).sendCode(
        "5492984123456",
        "123456",
      ),
    ).rejects.toThrow();
  }
  expect(log).not.toHaveBeenCalled();
  await createWhatsAppCodeSender({ production: false }).sendCode(
    "5492984123456",
    "123456",
  );
  expect(log).toHaveBeenCalledWith(
    "WhatsApp booking code (development only)",
    "5492984123456",
    "123456",
  );
});
