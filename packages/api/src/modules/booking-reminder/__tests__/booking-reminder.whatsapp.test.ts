import { beforeEach, describe, expect, it, vi } from "vitest";

import { UnconfirmedSendError } from "../../../lib/unconfirmed-send-error";
import { createWhatsAppReminderSender } from "../../../lib/whatsapp-reminder-sender";
import { createBookingReminderService } from "../booking-reminder.service";

const TZ = "America/Argentina/Buenos_Aires";
// 2026-03-10 20:30 in Buenos Aires (UTC-3): a cron run. `now` is injected,
// so these fixed dates never meet the real clock.
const NOW = new Date("2026-03-10T23:30:00Z");
const at = (iso: string) => new Date(iso);

const due = (overrides: Record<string, unknown> = {}) => ({
  accountId: "a-wa",
  bookingId: "b-wa",
  startsAt: at("2026-03-11T13:00:00Z"), // tomorrow 10:00 local
  accessToken: "tok_wa",
  clientName: "Ana",
  clientPhone: "5492984123456",
  timezone: TZ,
  professionalName: "Juan",
  professionalClerkUserId: "user_juan",
  professionalWhatsapp: "5492991234567",
  serviceName: "Limpieza facial",
  locationName: "Estudio Centro",
  locationAddress: "Islas Malvinas 221",
  accessStatus: "active",
  accessUntil: at("2026-12-31T00:00:00Z"),
  plan: "pro",
  ...overrides,
});

const createTestService = (
  opts: { whatsapp?: boolean; push?: boolean } = {},
) => {
  const repository = {
    findBookingByToken: vi.fn(),
    hasReminder: vi.fn(),
    upsert: vi.fn(),
    remove: vi.fn(),
    listUnsent: vi.fn().mockResolvedValue([]),
    claim: vi.fn(),
    release: vi.fn(),
    drop: vi.fn(),
    listWhatsAppDue: vi.fn(),
    claimWhatsApp: vi.fn().mockResolvedValue(true),
    releaseWhatsApp: vi.fn(),
    countWhatsAppMessages: vi.fn().mockResolvedValue([]),
  };
  const whatsapp = { send: vi.fn() };
  const sender = { send: vi.fn() };
  const log = vi.fn();
  const service = createBookingReminderService({
    repository,
    sender: opts.push ? sender : null,
    publicKey: null,
    whatsapp: opts.whatsapp === false ? null : whatsapp,
    isDemoUser: (id) => id === "user_demo",
    now: () => NOW,
    log,
  });
  return { service, repository, whatsapp, sender, log };
};

describe("booking reminder service: daily send by WhatsApp", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("keeps a timed-out push claim and does not send WhatsApp in the same run", async () => {
    const { service, repository, sender, whatsapp } = createTestService({
      push: true,
    });
    let claimed = false;
    repository.listUnsent.mockResolvedValue([
      {
        ...due(),
        id: "r1",
        endpoint: "https://push.example/1",
        p256dh: "key",
        auth: "auth",
      },
    ]);
    repository.claim.mockImplementation(() => {
      claimed = true;
      return true;
    });
    repository.release.mockImplementation(() => {
      claimed = false;
    });
    repository.listWhatsAppDue.mockImplementation(() =>
      claimed ? [] : [due()],
    );
    sender.send.mockRejectedValue(
      new UnconfirmedSendError("Push", "push exceeded 3000ms"),
    );

    // Counted, so a hanging push provider shows up in the cron summary.
    expect(await service.sendDue()).toMatchObject({
      sent: 0,
      failed: 0,
      unconfirmed: 1,
    });

    expect(repository.claim).toHaveBeenCalledExactlyOnceWith("b-wa", "r1", NOW);
    expect(repository.release).not.toHaveBeenCalled();
    expect(repository.drop).not.toHaveBeenCalled();
    expect(repository.claimWhatsApp).not.toHaveBeenCalled();
    expect(whatsapp.send).not.toHaveBeenCalled();
  });

  it("releases a definite push failure and sends WhatsApp in the same run", async () => {
    const { service, repository, sender, whatsapp } = createTestService({
      push: true,
    });
    repository.listUnsent.mockResolvedValue([
      {
        ...due(),
        id: "r1",
        endpoint: "https://push.example/1",
        p256dh: "key",
        auth: "auth",
      },
    ]);
    repository.claim.mockResolvedValue(true);
    repository.listWhatsAppDue.mockResolvedValue([due()]);
    sender.send.mockResolvedValue({
      ok: false,
      gone: false,
      error: "status 500",
    });

    expect(await service.sendDue()).toMatchObject({
      failed: 1,
      unconfirmed: 0,
      whatsappSent: 1,
    });

    expect(repository.release).toHaveBeenCalledExactlyOnceWith("b-wa", "r1");
    expect(whatsapp.send).toHaveBeenCalledOnce();
  });

  it("sends the template to tomorrow's bookings, claimed first", async () => {
    const { service, repository, whatsapp } = createTestService();
    repository.listWhatsAppDue.mockResolvedValue([
      // Meta refuses line breaks and tabs inside a parameter.
      due({ clientName: " Ana\n\tMaría " }),
    ]);

    const result = await service.sendDue();

    expect(repository.listWhatsAppDue).toHaveBeenCalledWith(
      NOW,
      at("2026-03-12T23:30:00Z"),
    );
    expect(whatsapp.send).toHaveBeenCalledWith(
      "5492984123456",
      {
        clientName: "Ana María",
        serviceName: "Limpieza facial",
        date: "miércoles 11/03",
        time: "10:00",
        professionalName: "Juan",
        place: "Islas Malvinas 221",
        helpPhone: "+5492991234567",
        token: "tok_wa",
      },
      { accountId: "a-wa", bookingId: "b-wa" },
    );
    expect(repository.claimWhatsApp).toHaveBeenCalledWith("b-wa", NOW);
    expect(repository.claimWhatsApp.mock.invocationCallOrder[0]).toBeLessThan(
      whatsapp.send.mock.invocationCallOrder[0] ?? 0,
    );
    expect(repository.releaseWhatsApp).not.toHaveBeenCalled();
    expect(result).toEqual({
      sent: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
      whatsappSent: 1,
      whatsappFailed: 0,
      whatsappUnconfirmed: 0,
    });
  });

  it("reminds a booking later today that is still 2 h away, however late it was booked", async () => {
    const { service, repository, whatsapp } = createTestService();
    // Today 22:45 local, 2 h 15 min after the run.
    repository.listWhatsAppDue.mockResolvedValue([
      due({ startsAt: at("2026-03-11T01:45:00Z") }),
    ]);

    expect(await service.sendDue()).toMatchObject({ whatsappSent: 1 });

    expect(repository.claimWhatsApp).toHaveBeenCalledWith("b-wa", NOW);
    expect(whatsapp.send).toHaveBeenCalledWith(
      "5492984123456",
      expect.objectContaining({ date: "martes 10/03", time: "22:45" }),
      { accountId: "a-wa", bookingId: "b-wa" },
    );
  });

  it("skips other days, the demo barber, an expired account, and a booking somebody else claimed", async () => {
    const { service, repository, whatsapp } = createTestService();
    repository.listWhatsAppDue.mockResolvedValue([
      // Today 21:45 local: less than 2 h after the 20:00 run.
      due({ bookingId: "today", startsAt: at("2026-03-11T00:45:00Z") }),
      due({ bookingId: "later", startsAt: at("2026-03-12T03:30:00Z") }),
      due({ bookingId: "demo", professionalClerkUserId: "user_demo" }),
      // S5: every message costs money; an expired account gets none.
      due({ bookingId: "expired", accessStatus: "suspended" }),
      due({ bookingId: "taken" }),
    ]);
    repository.claimWhatsApp.mockResolvedValue(false);

    const result = await service.sendDue();

    expect(repository.claimWhatsApp).toHaveBeenCalledTimes(1);
    expect(repository.claimWhatsApp).toHaveBeenCalledWith("taken", NOW);
    expect(whatsapp.send).not.toHaveBeenCalled();
    expect(result).toMatchObject({ whatsappSent: 0, whatsappFailed: 0 });
  });

  it("falls back on the place name and a generic service; without the professional's WhatsApp it stays in the manual list", async () => {
    const { service, repository, whatsapp, log } = createTestService();
    repository.listWhatsAppDue.mockResolvedValue([
      due({
        bookingId: "no-address",
        locationAddress: null,
        serviceName: null,
      }),
      due({ bookingId: "nothing", locationAddress: null, locationName: null }),
      due({ bookingId: "no-phone", professionalWhatsapp: null }),
      due({ bookingId: "no-digits", professionalWhatsapp: " - " }),
      due({
        bookingId: "formatted",
        professionalWhatsapp: "+54 9 299 123-4567",
      }),
    ]);

    await service.sendDue();

    // Meta refuses an empty parameter.
    expect(whatsapp.send).toHaveBeenNthCalledWith(
      1,
      "5492984123456",
      expect.objectContaining({
        serviceName: "atención",
        place: "Estudio Centro",
      }),
      { accountId: "a-wa", bookingId: "no-address" },
    );
    expect(whatsapp.send).toHaveBeenNthCalledWith(
      2,
      "5492984123456",
      expect.objectContaining({ place: "el local" }),
      expect.objectContaining({ accountId: "a-wa" }),
    );
    // Only digits reach Meta, whatever the stored format.
    expect(whatsapp.send).toHaveBeenNthCalledWith(
      3,
      "5492984123456",
      expect.objectContaining({ helpPhone: "+5492991234567" }),
      { accountId: "a-wa", bookingId: "formatted" },
    );
    expect(whatsapp.send).toHaveBeenCalledTimes(3);
    expect(repository.claimWhatsApp).not.toHaveBeenCalledWith("no-phone", NOW);
    expect(repository.claimWhatsApp).not.toHaveBeenCalledWith("no-digits", NOW);
    // A skip is visible in the logs, not only in the barber's manual list.
    expect(log).toHaveBeenCalledWith(
      "reminder: professional without WhatsApp, left in the manual list",
      "no-phone",
    );
    expect(log).toHaveBeenCalledWith(
      "reminder: professional without WhatsApp, left in the manual list",
      "no-digits",
    );
  });

  it("names the weekday without relying on the runtime's locale data", async () => {
    const { service, repository, whatsapp } = createTestService();
    repository.listWhatsAppDue.mockResolvedValue([due()]);
    // A Node build without full ICU answers locale calls in English.
    const locale = vi
      .spyOn(Date.prototype, "toLocaleDateString")
      .mockReturnValue("Wednesday");

    await service.sendDue();
    locale.mockRestore();

    expect(whatsapp.send).toHaveBeenCalledWith(
      "5492984123456",
      expect.objectContaining({ date: "miércoles 11/03" }),
      { accountId: "a-wa", bookingId: "b-wa" },
    );
  });

  it("sends nothing past the plan's 80 messages on Básico, counting every template", async () => {
    const { service, repository, whatsapp } = createTestService();
    repository.countWhatsAppMessages.mockResolvedValue([
      { accountId: "a-wa", sent: 79 },
    ]);
    repository.listWhatsAppDue.mockResolvedValue([
      due({ bookingId: "b1", plan: "basico" }),
      due({ bookingId: "b2", plan: "basico" }),
    ]);

    await service.sendDue();

    expect(whatsapp.send.mock.calls.map((call) => call[2].bookingId)).toEqual([
      "b1",
    ]);
  });

  it("sends no WhatsApp reminder on Free (a lapsed trial); the booking stays manual", async () => {
    const { service, repository, whatsapp } = createTestService();
    repository.listWhatsAppDue.mockResolvedValue([
      due({ accessStatus: "trial", accessUntil: at("2026-03-01T00:00:00Z") }),
    ]);

    await service.sendDue();

    expect(whatsapp.send).not.toHaveBeenCalled();
    expect(repository.claimWhatsApp).not.toHaveBeenCalled();
  });

  it("sends no more than 200 messages per Pro account in the UTC month; the rest stay manual", async () => {
    const { service, repository, whatsapp } = createTestService();
    repository.countWhatsAppMessages.mockResolvedValue([
      { accountId: "a-wa", sent: 198 },
    ]);
    repository.listWhatsAppDue.mockResolvedValue([
      due({ bookingId: "b1" }),
      due({ bookingId: "b2" }),
      due({ bookingId: "b3" }),
      due({ bookingId: "other", accountId: "a-other" }),
    ]);

    const result = await service.sendDue();

    expect(repository.countWhatsAppMessages).toHaveBeenCalledWith(
      ["a-wa", "a-other"],
      at("2026-03-01T00:00:00Z"),
      at("2026-04-01T00:00:00Z"),
    );
    expect(whatsapp.send.mock.calls.map((call) => call[2])).toEqual([
      { accountId: "a-wa", bookingId: "b1" },
      { accountId: "a-wa", bookingId: "b2" },
      { accountId: "a-other", bookingId: "other" },
    ]);
    expect(repository.claimWhatsApp).not.toHaveBeenCalledWith("b3", NOW);
    expect(result).toMatchObject({ whatsappSent: 3, whatsappFailed: 0 });
  });

  it("never gives back a slot a failed lookup did not take", async () => {
    const { service, repository, whatsapp } = createTestService();
    repository.countWhatsAppMessages.mockResolvedValue([
      { accountId: "a-wa", sent: 199 },
    ]);
    repository.listWhatsAppDue.mockResolvedValue([
      due({ bookingId: "bad-zone", timezone: "Not/AZone" }),
      due({ bookingId: "b1" }),
      due({ bookingId: "b2" }),
    ]);

    await service.sendDue();

    expect(whatsapp.send).toHaveBeenCalledTimes(1);
  });

  it("gives the slot of a refused send to a later batch", async () => {
    const { service, repository, whatsapp } = createTestService();
    repository.countWhatsAppMessages.mockResolvedValue([
      { accountId: "a-wa", sent: 199 },
    ]);
    // Batch 1 (20): b0 takes the last slot and Meta refuses it; batch 2 gets it back.
    const ids = Array.from({ length: 21 }, (_, i) => `b${i}`);
    repository.listWhatsAppDue.mockResolvedValue(
      ids.map((bookingId) => due({ bookingId })),
    );
    whatsapp.send
      .mockRejectedValueOnce(new Error("HTTP 400"))
      .mockResolvedValue(undefined);

    await service.sendDue();

    expect(whatsapp.send.mock.calls.map((call) => call[2].bookingId)).toEqual([
      "b0",
      "b20",
    ]);
  });

  it("releases a failed send so the barber's list gets it, and keeps going", async () => {
    const { service, repository, whatsapp, log } = createTestService();
    repository.listWhatsAppDue.mockResolvedValue([
      due({ bookingId: "bad" }),
      due({ bookingId: "good", clientName: " \n " }),
    ]);
    repository.claimWhatsApp.mockResolvedValue(true);
    whatsapp.send
      .mockRejectedValueOnce(new Error("HTTP 400"))
      .mockResolvedValueOnce(undefined);

    const result = await service.sendDue();

    expect(repository.releaseWhatsApp).toHaveBeenCalledTimes(1);
    expect(repository.releaseWhatsApp).toHaveBeenCalledWith("bad");
    // A template parameter cannot be empty.
    expect(whatsapp.send).toHaveBeenLastCalledWith(
      "5492984123456",
      expect.objectContaining({ clientName: "cliente" }),
      { accountId: "a-wa", bookingId: "good" },
    );
    expect(log).toHaveBeenCalled();
    expect(result).toMatchObject({ whatsappSent: 1, whatsappFailed: 1 });
  });

  it("reports a failed lookup without throwing: the cron's other jobs must run", async () => {
    const { service, repository, log } = createTestService();
    repository.listUnsent.mockResolvedValue([]);
    repository.listWhatsAppDue.mockRejectedValue(new Error("db down"));

    expect(await service.sendDue()).toEqual({
      sent: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
      whatsappSent: 0,
      whatsappFailed: 0,
      whatsappUnconfirmed: 0,
    });
    expect(log).toHaveBeenCalled();
  });

  it("still reminds by WhatsApp when the push lookup fails", async () => {
    const { service, repository, whatsapp, log } = createTestService({
      push: true,
    });
    repository.listUnsent.mockRejectedValue(new Error("db down"));
    repository.listWhatsAppDue.mockResolvedValue([due()]);
    repository.claimWhatsApp.mockResolvedValue(true);

    const result = await service.sendDue();

    expect(whatsapp.send).toHaveBeenCalledTimes(1);
    expect(repository.claimWhatsApp).toHaveBeenCalledExactlyOnceWith(
      "b-wa",
      NOW,
    );
    expect(repository.releaseWhatsApp).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(
      "reminder: push run failed",
      expect.any(Error),
    );
    expect(result).toEqual({
      sent: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
      whatsappSent: 1,
      whatsappFailed: 0,
      whatsappUnconfirmed: 0,
    });
  });

  it("retries a failed release once, so a refused send is not left marked as sent", async () => {
    const { service, repository, whatsapp, log } = createTestService();
    repository.listWhatsAppDue.mockResolvedValue([due()]);
    repository.claimWhatsApp.mockResolvedValue(true);
    whatsapp.send.mockRejectedValue(new Error("HTTP 400"));
    repository.releaseWhatsApp
      .mockRejectedValueOnce(new Error("db blip"))
      .mockResolvedValueOnce(undefined);

    const result = await service.sendDue();

    expect(repository.releaseWhatsApp).toHaveBeenCalledTimes(2);
    expect(repository.releaseWhatsApp).toHaveBeenNthCalledWith(1, "b-wa");
    expect(repository.releaseWhatsApp).toHaveBeenNthCalledWith(2, "b-wa");
    expect(repository.claimWhatsApp).toHaveBeenCalledExactlyOnceWith(
      "b-wa",
      NOW,
    );
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "reminder: WhatsApp send failed",
      expect.any(Error),
    );
    expect(result).toEqual({
      sent: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
      whatsappSent: 0,
      whatsappFailed: 1,
      whatsappUnconfirmed: 0,
    });
  });

  it("logs a release only after both attempts fail and continues", async () => {
    const { service, repository, whatsapp, log } = createTestService();
    const sendError = new Error("HTTP 400");
    const releaseError = new Error("second release failed");
    repository.listWhatsAppDue.mockResolvedValue([due()]);
    whatsapp.send.mockRejectedValue(sendError);
    repository.releaseWhatsApp
      .mockRejectedValueOnce(new Error("first release failed"))
      .mockRejectedValueOnce(releaseError);
    expect(await service.sendDue()).toEqual({
      sent: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
      whatsappSent: 0,
      whatsappFailed: 1,
      whatsappUnconfirmed: 0,
    });
    expect(repository.claimWhatsApp).toHaveBeenCalledExactlyOnceWith(
      "b-wa",
      NOW,
    );
    expect(repository.releaseWhatsApp.mock.calls).toEqual([["b-wa"], ["b-wa"]]);
    expect(log.mock.calls).toEqual([
      ["reminder: WhatsApp send failed", sendError],
      ["reminder: could not release a WhatsApp reminder", releaseError],
    ]);
  });

  it("releases a connection failure rather than keeping an unconfirmed claim", async () => {
    const { service, repository, whatsapp, log } = createTestService();
    const error = new TypeError("fetch failed");
    repository.listWhatsAppDue.mockResolvedValue([due()]);
    whatsapp.send.mockRejectedValue(error);
    expect(await service.sendDue()).toEqual({
      sent: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
      whatsappSent: 0,
      whatsappFailed: 1,
      whatsappUnconfirmed: 0,
    });
    expect(repository.claimWhatsApp).toHaveBeenCalledExactlyOnceWith(
      "b-wa",
      NOW,
    );
    expect(repository.releaseWhatsApp).toHaveBeenCalledExactlyOnceWith("b-wa");
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "reminder: WhatsApp send failed",
      error,
    );
  });

  it.each([132001, 131026])(
    "logs only HTTP status and Meta code %i for a refusal",
    async (code) => {
      const { service, repository, whatsapp, log } = createTestService();
      repository.listWhatsAppDue.mockResolvedValue([due()]);
      const sender = createWhatsAppReminderSender({
        phoneNumberId: "12345",
        accessToken: "secret",
        production: true,
        fetch: vi.fn<typeof fetch>().mockResolvedValue(
          new Response(
            JSON.stringify({
              error: { code, message: "secret 5492984123456 tok_wa" },
            }),
            { status: 400 },
          ),
        ),
      });
      whatsapp.send.mockImplementation(
        (...args: Parameters<typeof sender.send>) => sender.send(...args),
      );

      expect(await service.sendDue()).toEqual({
        sent: 0,
        dropped: 0,
        failed: 0,
        unconfirmed: 0,
        whatsappSent: 0,
        whatsappFailed: 1,
        whatsappUnconfirmed: 0,
      });
      expect(repository.claimWhatsApp).toHaveBeenCalledExactlyOnceWith(
        "b-wa",
        NOW,
      );
      expect(repository.releaseWhatsApp).toHaveBeenCalledExactlyOnceWith(
        "b-wa",
      );
      expect(log).toHaveBeenCalledExactlyOnceWith(
        "reminder: WhatsApp send failed",
        new Error(`WhatsApp reminder failed: HTTP 400 (Meta code ${code})`),
      );
    },
  );

  it.each(["TimeoutError", "AbortError"])(
    "keeps the claim after %s: Meta may have delivered it",
    async (name) => {
      const { service, repository, whatsapp, log } = createTestService();
      repository.listWhatsAppDue.mockResolvedValue([due()]);
      repository.claimWhatsApp.mockResolvedValue(true);
      const sender = createWhatsAppReminderSender({
        phoneNumberId: "12345",
        accessToken: "secret",
        production: true,
        fetch: vi
          .fn<typeof fetch>()
          .mockRejectedValue(
            Object.assign(new Error("secret 5492984123456 tok_wa"), { name }),
          ),
      });
      whatsapp.send.mockImplementation(
        (...args: Parameters<typeof sender.send>) => sender.send(...args),
      );
      const error = new UnconfirmedSendError("WhatsApp reminder", name);

      const result = await service.sendDue();

      expect(repository.releaseWhatsApp).not.toHaveBeenCalled();
      expect(repository.claimWhatsApp).toHaveBeenCalledExactlyOnceWith(
        "b-wa",
        NOW,
      );
      expect(log).toHaveBeenCalledExactlyOnceWith(
        "reminder: WhatsApp send unconfirmed, kept as sent",
        error,
      );
      expect(result).toEqual({
        sent: 0,
        dropped: 0,
        failed: 0,
        unconfirmed: 0,
        whatsappSent: 0,
        whatsappFailed: 0,
        whatsappUnconfirmed: 1,
      });
    },
  );

  it("sends in batches of 20, never all at once", async () => {
    const { service, repository, whatsapp, log } = createTestService();
    repository.listWhatsAppDue.mockResolvedValue(
      Array.from({ length: 45 }, (_, i) => due({ bookingId: `b-${i}` })),
    );
    repository.claimWhatsApp.mockResolvedValue(true);
    const finish: (() => void)[] = [];
    whatsapp.send.mockImplementation(
      () => new Promise<void>((resolve) => finish.push(resolve)),
    );
    const run = service.sendDue();
    await vi.waitFor(() => expect(whatsapp.send).toHaveBeenCalledTimes(20));
    finish.slice(0, 19).forEach((resolve) => resolve());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(repository.claimWhatsApp).toHaveBeenCalledTimes(20);
    finish[19]?.();
    await vi.waitFor(() => expect(whatsapp.send).toHaveBeenCalledTimes(40));
    finish.slice(20, 40).forEach((resolve) => resolve());
    await vi.waitFor(() => expect(whatsapp.send).toHaveBeenCalledTimes(45));
    finish.slice(40).forEach((resolve) => resolve());
    expect(await run).toEqual({
      sent: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
      whatsappSent: 45,
      whatsappFailed: 0,
      whatsappUnconfirmed: 0,
    });
    expect(repository.claimWhatsApp.mock.calls).toEqual(
      Array.from({ length: 45 }, (_, i) => [`b-${i}`, NOW]),
    );
    expect(repository.releaseWhatsApp).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });

  it("stays off without the port: no lookup, the push result is unchanged", async () => {
    const { service, repository } = createTestService({ whatsapp: false });

    expect(await service.sendDue()).toEqual({
      sent: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
    });
    expect(repository.listWhatsAppDue).not.toHaveBeenCalled();
  });

  it("propagates a push lookup failure unchanged while WhatsApp is off", async () => {
    const { service, repository, whatsapp, log } = createTestService({
      whatsapp: false,
      push: true,
    });
    const error = new Error("db down");
    repository.listUnsent.mockRejectedValue(error);
    await expect(service.sendDue()).rejects.toBe(error);
    expect(repository.listWhatsAppDue).not.toHaveBeenCalled();
    expect(repository.claimWhatsApp).not.toHaveBeenCalled();
    expect(repository.releaseWhatsApp).not.toHaveBeenCalled();
    expect(whatsapp.send).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});
