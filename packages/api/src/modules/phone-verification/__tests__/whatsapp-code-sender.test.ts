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

it("logs Meta's numeric error code, so a missing template (132001) shows at once", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const body = {
    error: { code: 132001, message: "Template name does not exist" },
  };
  const sender = createWhatsAppCodeSender({
    phoneNumberId: "12345",
    accessToken: "secret",
    production: true,
    fetch: vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify(body), { status: 404 })),
  });
  await expect(sender.sendCode("5492984123456", "123456")).rejects.toThrow(
    "404",
  );
  expect(log).toHaveBeenCalledWith(
    "WhatsApp code delivery failed: HTTP 404 (Meta code 132001); phone=***456",
  );
});

it.each([
  ["AbortError", "abort"],
  ["TimeoutError", "timeout"],
  ["TypeError", "network error"],
])(
  "keeps the code and its budget when %s leaves the delivery unconfirmed",
  async (name, failure) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const repository = createPhoneVerificationFake();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockImplementationOnce((_url, init) => {
        expect(init?.signal).toBeInstanceOf(AbortSignal);
        // Meta may have accepted the message; aborting does not unsend it.
        throw name === "TypeError"
          ? new TypeError("fetch failed")
          : new DOMException("secret provider details", name);
      });
    const service = createPhoneVerificationService({
      repository,
      now: () => new Date("2026-11-15T12:00:00Z"),
      generateCode: vi
        .fn<() => string>()
        .mockReturnValueOnce("111111")
        .mockReturnValueOnce("222222"),
      sender: createWhatsAppCodeSender({
        phoneNumberId: "12345",
        accessToken: "secret",
        production: true,
        fetch: fetcher,
      }),
    });

    await service.requestCode("account", "5492984123456");
    await expect(
      service.requestCode("account", "5492984123456"),
    ).resolves.toEqual({ expiresAt: new Date("2026-11-15T12:10:00Z") });

    // Both rows stay: they count toward the hourly budget.
    expect(repository.codes).toHaveLength(2);
    expect(repository.codes.every((c) => c.usedAt === null)).toBe(true);
    expect(log).toHaveBeenCalledWith(
      `WhatsApp code delivery unconfirmed: ${failure}; phone=***456`,
    );
    // The possibly delivered code works.
    await expect(
      service.verifyCode("account", "5492984123456", "222222"),
    ).resolves.toMatchObject({ proofToken: expect.any(String) });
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
