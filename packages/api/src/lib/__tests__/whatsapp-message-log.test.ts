import { afterEach, describe, expect, it, vi } from "vitest";

import { createWhatsAppCancellationSender } from "../whatsapp-cancellation-sender";
import { createWhatsAppCodeSender } from "../whatsapp-code-sender";
import { createWhatsAppReminderSender } from "../whatsapp-reminder-sender";

const phone = "5491112345678";
const context = { accountId: "account", bookingId: "booking" };
const notice = {
  name: "Estudio Centro",
  date: "05/11/2026",
  time: "22:15",
  reason: "Cambio de horario",
  slug: "estudio-centro",
};
const reminder = {
  clientName: "Ana",
  serviceName: "Limpieza",
  date: notice.date,
  time: notice.time,
  professionalName: "Juan",
  place: "El local",
  helpPhone: "+5491112345679",
  token: "private-token",
};

describe.each([
  {
    name: "booking code",
    template: "booking_code",
    category: "authentication",
    accountId: context.accountId,
    bookingId: null,
    send: (deps: Parameters<typeof createWhatsAppCodeSender>[0]) =>
      createWhatsAppCodeSender(deps).sendCode(
        phone,
        "123456",
        context.accountId,
      ),
  },
  {
    name: "signup code",
    template: "booking_code",
    category: "authentication",
    accountId: null,
    bookingId: null,
    send: (deps: Parameters<typeof createWhatsAppCodeSender>[0]) =>
      createWhatsAppCodeSender(deps).sendCode(phone, "123456"),
  },
  {
    name: "reminder",
    template: "booking_reminder_v2",
    category: "utility",
    ...context,
    send: (deps: Parameters<typeof createWhatsAppReminderSender>[0]) =>
      createWhatsAppReminderSender(deps).send(phone, reminder, context),
  },
  {
    name: "cancellation",
    template: "booking_cancelled",
    category: "utility",
    ...context,
    send: (deps: Parameters<typeof createWhatsAppCancellationSender>[0]) =>
      createWhatsAppCancellationSender(deps).send(phone, notice, context),
  },
])("$name send log", ({ send, name, ...expected }) => {
  const config = {
    production: true,
    phoneNumberId: "123",
    accessToken: "secret",
  };
  const setup = () => {
    const fetch = vi.fn<typeof globalThis.fetch>();
    const record = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    return { ...config, record, fetch };
  };

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("records a sent response with only the phone's last three digits", async () => {
    const deps = setup();
    deps.fetch.mockResolvedValue(
      Response.json({ messages: [{ id: "wamid.1" }] }),
    );

    await send(deps);

    expect(deps.record).toHaveBeenCalledExactlyOnceWith({
      ...expected,
      outcome: "sent",
      phoneLast3: "678",
      wamid: "wamid.1",
      estimatedCostUsd: "0.0299",
    });
  });

  it("records sent even without a readable response body", async () => {
    const deps = setup();
    deps.fetch.mockResolvedValue(new Response("not JSON"));

    await send(deps);

    expect(deps.record).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ outcome: "sent", wamid: null }),
    );
  });

  it.each([400, 408, 502])(
    "records HTTP %i without changing send behavior",
    async (status) => {
      const deps = setup();
      deps.fetch.mockResolvedValue(new Response(null, { status }));

      await expect(send(deps)).rejects.toThrow(`HTTP ${status}`);

      const outcome =
        name === "cancellation" && status !== 400 ? "unconfirmed" : "failed";
      expect(deps.record).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ outcome, wamid: null }),
      );
    },
  );

  it.each(["TimeoutError", "AbortError", "TypeError"])(
    "records a thrown %s as unconfirmed",
    async (errorName) => {
      const deps = setup();
      deps.fetch.mockRejectedValue(new DOMException("private data", errorName));

      await expect(send(deps)).rejects.toThrow();

      expect(deps.record).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ outcome: "unconfirmed", wamid: null }),
      );
    },
  );

  it("does not record a development dry run", async () => {
    const deps = setup();
    vi.spyOn(console, "info").mockImplementation(() => undefined);

    await send({ production: false, fetch: deps.fetch, record: deps.record });

    expect(deps.fetch).not.toHaveBeenCalled();
    expect(deps.record).not.toHaveBeenCalled();
  });

  it("does not fail the send or leak details if the record insert rejects", async () => {
    const deps = setup();
    deps.fetch.mockResolvedValue(new Response());
    deps.record.mockRejectedValue(new Error(`private ${phone}`));

    await expect(send(deps)).resolves.toBe(
      name === "cancellation" ? true : undefined,
    );

    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "WhatsApp message log insert failed",
    );
  });

  it("returns the send result if the insert stalls, even if it later rejects", async () => {
    vi.useFakeTimers();
    const deps = setup();
    deps.fetch.mockResolvedValue(new Response());
    const pending = new AbortController();
    deps.record.mockReturnValue(
      new Promise<void>((_, reject) => {
        pending.signal.addEventListener(
          "abort",
          () => reject(new Error("private details")),
          { once: true },
        );
      }),
    );

    const result = send(deps);
    await vi.advanceTimersByTimeAsync(500);
    await expect(result).resolves.toBe(
      name === "cancellation" ? true : undefined,
    );
    pending.abort();
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "WhatsApp message log insert failed",
    );
  });
});
