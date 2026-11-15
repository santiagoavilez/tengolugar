import { afterEach, expect, it, vi } from "vitest";

import { createWhatsAppCodeSender } from "../../../lib/whatsapp-code-sender";
import { createPhoneVerificationFake } from "../../../testing/phone-verification-fake";
import { createPhoneVerificationService } from "../phone-verification.service";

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

it("logs one masked failure with HTTP status and never logs the code or credentials", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const sender = createWhatsAppCodeSender({
    phoneNumberId: "12345",
    accessToken: "secret",
    production: true,
    fetch: vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("secret", { status: 400 })),
  });
  await expect(sender.sendCode("5492984123456", "123456")).rejects.toThrow(
    "400",
  );
  expect(log).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith(
    "WhatsApp code delivery failed: HTTP 400; phone=***456",
  );
  expect(JSON.stringify(log.mock.calls)).not.toMatch(
    /5492984123456|123456|secret/,
  );
});

it.each(["AbortError", "TimeoutError"])(
  "passes an AbortSignal and surfaces %s as Spanish SERVICE_UNAVAILABLE",
  async (name) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const repository = createPhoneVerificationFake();
    const fetcher = vi.fn<typeof fetch>().mockImplementation((_url, init) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      throw new DOMException("secret provider details", name);
    });
    const service = createPhoneVerificationService({
      repository,
      now: () => new Date("2026-11-15T12:00:00Z"),
      sender: createWhatsAppCodeSender({
        phoneNumberId: "12345",
        accessToken: "secret",
        production: true,
        fetch: fetcher,
      }),
    });
    await expect(
      service.requestCode("account", "5492984123456"),
    ).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message:
        "No pudimos enviar el código por WhatsApp. Probá de nuevo en un momento.",
    });
    expect(repository.codes).toHaveLength(0);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      `WhatsApp code delivery failed: ${name === "AbortError" ? "abort" : "timeout"}; phone=***456`,
    );
  },
);

it("logs missing production credentials with only the last three phone digits", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  await expect(
    createWhatsAppCodeSender({ production: true }).sendCode(
      "5492984123456",
      "123456",
    ),
  ).rejects.toThrow("missing");
  expect(log).toHaveBeenCalledTimes(1);
  expect(log).toHaveBeenCalledWith(
    "WhatsApp code delivery failed: missing credentials; phone=***456",
  );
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
