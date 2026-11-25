import { afterEach, expect, it, vi } from "vitest";

import { UnconfirmedSendError } from "../unconfirmed-send-error";
import { createWhatsAppReminderSender } from "../whatsapp-reminder-sender";

afterEach(() => vi.restoreAllMocks());

const reminder = {
  clientName: "Ana",
  serviceName: "Limpieza facial",
  date: "martes 25/11",
  time: "10:00",
  professionalName: "Juan",
  place: "Islas Malvinas 221",
  helpPhone: "+5492991234567",
  token: "tok_wa",
};

it("sends the es_AR booking_reminder_v2 template with seven body parameters and its link button", async () => {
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
          name: "booking_reminder_v2",
          language: { code: "es_AR" },
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: "Ana" },
                { type: "text", text: "Limpieza facial" },
                { type: "text", text: "martes 25/11" },
                { type: "text", text: "10:00" },
                { type: "text", text: "Juan" },
                { type: "text", text: "Islas Malvinas 221" },
                { type: "text", text: "+5492991234567" },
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
  expect(console.info).toHaveBeenCalledExactlyOnceWith(
    "WhatsApp reminder (development only)",
  );
});

it("adds Meta's error code, so a template problem and a bad number differ in the log", async () => {
  const sender = createWhatsAppReminderSender({
    phoneNumberId: "12345",
    accessToken: "secret",
    production: true,
    fetch: vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: 132001, message: "Template name does not exist" },
        }),
        { status: 400 },
      ),
    ),
  });

  await expect(sender.send("5492984123456", reminder)).rejects.toThrow(
    "WhatsApp reminder failed: HTTP 400 (Meta code 132001)",
  );
});

it.each(["TimeoutError", "AbortError"])(
  "reports %s as unconfirmed without exposing error text",
  async (name) => {
    const timeout = Object.assign(new Error("timed out"), {
      name,
    });
    const send = (failure: Error) =>
      createWhatsAppReminderSender({
        phoneNumberId: "12345",
        accessToken: "secret",
        production: true,
        fetch: vi.fn<typeof fetch>().mockRejectedValue(failure),
      }).send("5492984123456", reminder);

    await expect(send(timeout)).rejects.toBeInstanceOf(UnconfirmedSendError);
    await expect(send(timeout)).rejects.toThrow(
      `WhatsApp reminder delivery unconfirmed: ${name}`,
    );
  },
);

it("reports a dropped connection as unconfirmed (Meta may have accepted the POST), without its error text", async () => {
  const sender = createWhatsAppReminderSender({
    phoneNumberId: "12345",
    accessToken: "secret",
    production: true,
    fetch: vi
      .fn<typeof fetch>()
      .mockRejectedValue(
        new TypeError("fetch failed: secret 5492984123456 tok_wa"),
      ),
  });
  const sent = sender.send("5492984123456", reminder);

  await expect(sent).rejects.toBeInstanceOf(UnconfirmedSendError);
  await expect(sent).rejects.toThrow(
    /^WhatsApp reminder delivery unconfirmed: connection error$/,
  );
});

it.each([
  [
    JSON.stringify({
      error: { code: 131026, message: "secret 5492984123456 tok_wa" },
    }),
    " (Meta code 131026)",
  ],
  [JSON.stringify({ error: { code: "secret" } }), ""],
  ["null", ""],
  ["not JSON", ""],
])(
  "keeps only the HTTP status and numeric Meta code from %s",
  async (body, suffix) => {
    const sender = createWhatsAppReminderSender({
      phoneNumberId: "12345",
      accessToken: "secret",
      production: true,
      fetch: vi
        .fn<typeof fetch>()
        .mockResolvedValue(new Response(body, { status: 400 })),
    });
    await expect(sender.send("5492984123456", reminder)).rejects.toThrow(
      new Error(`WhatsApp reminder failed: HTTP 400${suffix}`),
    );
  },
);
