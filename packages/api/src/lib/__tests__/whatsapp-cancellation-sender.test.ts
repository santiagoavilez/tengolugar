import { describe, expect, it, vi } from "vitest";

import { UnconfirmedSendError } from "../unconfirmed-send-error";
import { createWhatsAppCancellationSender } from "../whatsapp-cancellation-sender";

const phone = "5491112345678";
const notice = {
  name: "Estudio Centro",
  date: "05/11/2026",
  time: "22:15",
  reason: "Cambio de horario",
  slug: "estudio-centro",
};
const config = {
  production: true,
  phoneNumberId: "123",
  accessToken: "secret",
};

describe("WhatsApp cancellation sender", () => {
  it("posts the utility template with the public booking slug", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response());
    const sender = createWhatsAppCancellationSender({ ...config, fetch });

    await expect(sender.send(phone, notice)).resolves.toBe(true);
    const [url, request] = fetch.mock.calls[0] ?? [];
    expect(url).toBe("https://graph.facebook.com/v25.0/123/messages");
    expect(request).toMatchObject({
      method: "POST",
      headers: {
        Authorization: "Bearer secret",
        "Content-Type": "application/json",
      },
    });
    expect(JSON.parse(request?.body as string)).toEqual({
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
              "Estudio Centro",
              "05/11/2026",
              "22:15",
              "Cambio de horario",
            ].map((text) => ({ type: "text", text })),
          },
          {
            type: "button",
            sub_type: "url",
            index: "0",
            parameters: [{ type: "text", text: "estudio-centro" }],
          },
        ],
      },
    });
  });

  it("rejects a Meta refusal with status and code only", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(
        Response.json(
          { error: { code: 132001, message: "private data" } },
          { status: 400 },
        ),
      );
    const sender = createWhatsAppCancellationSender({ ...config, fetch });

    await expect(sender.send(phone, notice)).rejects.toThrow(
      /^WhatsApp cancellation failed: HTTP 400 \(Meta code 132001\)$/,
    );
  });

  it("classifies a timeout as unconfirmed", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    try {
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockRejectedValue(new DOMException("private data", "TimeoutError"));
      const sender = createWhatsAppCancellationSender({ ...config, fetch });
      await expect(sender.send(phone, notice)).rejects.toBeInstanceOf(
        UnconfirmedSendError,
      );
      expect(timeout).toHaveBeenCalledWith(10_000);
      expect(fetch.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    } finally {
      timeout.mockRestore();
    }
  });

  it("classifies a gateway failure as unconfirmed", async () => {
    const fetch = vi
      .fn<typeof globalThis.fetch>()
      .mockResolvedValue(new Response(null, { status: 502 }));
    const sender = createWhatsAppCancellationSender({ ...config, fetch });
    await expect(sender.send(phone, notice)).rejects.toBeInstanceOf(
      UnconfirmedSendError,
    );
  });

  it("throws without credentials in production and logs a dry run in development", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const fetch = vi.fn<typeof globalThis.fetch>();
    try {
      await expect(
        createWhatsAppCancellationSender({ production: true, fetch }).send(
          phone,
          notice,
        ),
      ).rejects.toThrow("WhatsApp credentials are missing");
      await expect(
        createWhatsAppCancellationSender({ production: false, fetch }).send(
          phone,
          notice,
        ),
      ).resolves.toBe(false);
      expect(info).toHaveBeenCalledExactlyOnceWith(
        "WhatsApp cancellation (development only)",
      );
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      info.mockRestore();
    }
  });
});
