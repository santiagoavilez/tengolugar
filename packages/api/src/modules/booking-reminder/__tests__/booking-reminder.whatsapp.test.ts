import { beforeEach, describe, expect, it, vi } from "vitest";

import { createBookingReminderService } from "../booking-reminder.service";

const TZ = "America/Argentina/Buenos_Aires";
// 2026-03-10 20:30 in Buenos Aires (UTC-3): a cron run. `now` is injected,
// so these fixed dates never meet the real clock.
const NOW = new Date("2026-03-10T23:30:00Z");
const at = (iso: string) => new Date(iso);

const due = (overrides: Record<string, unknown> = {}) => ({
  bookingId: "b-wa",
  startsAt: at("2026-03-11T13:00:00Z"), // tomorrow 10:00 local
  accessToken: "tok_wa",
  clientName: "Ana",
  clientPhone: "5492984123456",
  timezone: TZ,
  professionalName: "Juan",
  professionalClerkUserId: "user_juan",
  ...overrides,
});

const createTestService = (opts: { whatsapp?: boolean } = {}) => {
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
  };
  const whatsapp = { send: vi.fn() };
  const log = vi.fn();
  const service = createBookingReminderService({
    repository,
    sender: null,
    publicKey: null,
    whatsapp: opts.whatsapp === false ? null : whatsapp,
    isDemoUser: (id) => id === "user_demo",
    now: () => NOW,
    log,
  });
  return { service, repository, whatsapp, log };
};

describe("booking reminder service: daily send by WhatsApp", () => {
  beforeEach(() => {
    vi.resetAllMocks();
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
      48,
    );
    expect(whatsapp.send).toHaveBeenCalledWith("5492984123456", {
      clientName: "Ana María",
      time: "10:00",
      professionalName: "Juan",
      token: "tok_wa",
    });
    expect(repository.claimWhatsApp).toHaveBeenCalledWith("b-wa", NOW);
    expect(repository.claimWhatsApp.mock.invocationCallOrder[0]).toBeLessThan(
      whatsapp.send.mock.invocationCallOrder[0] ?? 0,
    );
    expect(repository.releaseWhatsApp).not.toHaveBeenCalled();
    expect(result).toEqual({
      sent: 0,
      dropped: 0,
      failed: 0,
      whatsappSent: 1,
      whatsappFailed: 0,
    });
  });

  it("skips other days, the demo barber, and a booking somebody else claimed", async () => {
    const { service, repository, whatsapp } = createTestService();
    repository.listWhatsAppDue.mockResolvedValue([
      due({ bookingId: "today", startsAt: at("2026-03-11T02:00:00Z") }),
      due({ bookingId: "later", startsAt: at("2026-03-12T03:30:00Z") }),
      due({ bookingId: "demo", professionalClerkUserId: "user_demo" }),
      due({ bookingId: "taken" }),
    ]);
    repository.claimWhatsApp.mockResolvedValue(false);

    const result = await service.sendDue();

    expect(repository.claimWhatsApp).toHaveBeenCalledTimes(1);
    expect(repository.claimWhatsApp).toHaveBeenCalledWith("taken", NOW);
    expect(whatsapp.send).not.toHaveBeenCalled();
    expect(result).toMatchObject({ whatsappSent: 0, whatsappFailed: 0 });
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
      whatsappSent: 0,
      whatsappFailed: 0,
    });
    expect(log).toHaveBeenCalled();
  });

  it("stays off without the port: no lookup, the push result is unchanged", async () => {
    const { service, repository } = createTestService({ whatsapp: false });

    expect(await service.sendDue()).toEqual({ sent: 0, dropped: 0, failed: 0 });
    expect(repository.listWhatsAppDue).not.toHaveBeenCalled();
  });
});
