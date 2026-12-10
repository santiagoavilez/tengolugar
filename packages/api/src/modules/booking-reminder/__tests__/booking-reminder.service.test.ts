import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createBookingReminderService,
  reminderDue,
  reminderWindowLeft,
} from "../booking-reminder.service";

const TZ = "America/Argentina/Buenos_Aires";
// 2026-03-10 20:30 in Buenos Aires (UTC-3): a cron run. `now` is injected,
// so these fixed dates never meet the real clock.
const NOW = new Date("2026-03-10T23:30:00Z");
const at = (iso: string) => new Date(iso);

const device = {
  endpoint: "https://fcm.googleapis.com/fcm/send/1",
  p256dh: "BNcR",
  auth: "tBHI",
};
const booking = {
  id: "b1",
  accountId: "acc_1",
  status: "confirmed",
  startsAt: at("2026-03-11T13:00:00Z"),
};
const due = (overrides: { id?: string } & Record<string, unknown> = {}) => ({
  id: "r1",
  bookingId: `b-${overrides.id ?? "r1"}`,
  ...device,
  startsAt: at("2026-03-11T13:00:00Z"), // tomorrow 10:00 local
  accessToken: "tok_1",
  timezone: TZ,
  professionalName: "Juan",
  serviceName: "Corte",
  accessStatus: "active",
  accessUntil: at("2026-12-31T00:00:00Z"),
  ...overrides,
});

const createTestService = (opts: { sender?: boolean } = {}) => {
  const repository = {
    findBookingByToken: vi.fn(),
    hasReminder: vi.fn(),
    upsert: vi.fn(),
    remove: vi.fn(),
    listUnsent: vi.fn(),
    claim: vi.fn(),
    release: vi.fn(),
    drop: vi.fn(),
    listWhatsAppDue: vi.fn(),
    claimWhatsApp: vi.fn(),
    releaseWhatsApp: vi.fn(),
    countWhatsAppReminders: vi.fn(),
  };
  const sender = { send: vi.fn() };
  const log = vi.fn();
  const service = createBookingReminderService({
    repository: repository,
    sender: opts.sender === false ? null : sender,
    publicKey: opts.sender === false ? null : "BPublic",
    now: () => NOW,
    log,
  });
  return { service, repository, sender, log };
};

describe("booking reminder service: opt-in", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("stores the device of an upcoming active booking", async () => {
    const { service, repository } = createTestService();
    repository.findBookingByToken.mockResolvedValue(booking);

    await service.subscribe("tok_1", device);

    expect(repository.upsert).toHaveBeenCalledWith("acc_1", "b1", device);
  });

  it("refuses a past or cancelled booking", async () => {
    const { service, repository } = createTestService();
    for (const b of [
      { ...booking, startsAt: at("2026-03-10T23:00:00Z") },
      { ...booking, status: "cancelled" },
    ]) {
      repository.findBookingByToken.mockResolvedValueOnce(b);
      await expect(service.subscribe("tok_1", device)).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Este turno ya no admite recordatorios",
      });
    }
    expect(repository.upsert).not.toHaveBeenCalled();
  });

  it("answers NOT_FOUND for an unknown token, on every procedure", async () => {
    const { service, repository } = createTestService();
    repository.findBookingByToken.mockResolvedValue(null);

    for (const call of [
      () => service.subscribe("nope", device),
      () => service.unsubscribe("nope"),
      () => service.status("nope"),
    ])
      await expect(call()).rejects.toMatchObject({
        code: "NOT_FOUND",
        message: "No encontramos este turno",
      });
    expect(repository.upsert).not.toHaveBeenCalled();
    expect(repository.remove).not.toHaveBeenCalled();
  });

  it("is off without VAPID keys: subscribe fails, publicKey is null", async () => {
    const { service, repository } = createTestService({ sender: false });
    repository.findBookingByToken.mockResolvedValue(booking);

    expect(service.publicKey()).toBeNull();
    await expect(service.subscribe("tok_1", device)).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    expect(repository.upsert).not.toHaveBeenCalled();
  });

  it("turns off and reports the state of the booking's reminder", async () => {
    const { service, repository } = createTestService();
    repository.findBookingByToken.mockResolvedValue(booking);
    repository.hasReminder.mockResolvedValue(true);

    expect(await service.status("tok_1")).toEqual({ on: true });
    await service.unsubscribe("tok_1");

    expect(repository.hasReminder).toHaveBeenCalledWith("b1");
    expect(repository.remove).toHaveBeenCalledWith("b1");
  });
});

describe("booking reminder service: daily send", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("sends tomorrow's reminders once and opens the private link", async () => {
    const { service, repository, sender } = createTestService();
    repository.listUnsent.mockResolvedValue([due()]);
    repository.claim.mockResolvedValue(true);
    sender.send.mockResolvedValue({ ok: true });

    const result = await service.sendDue();

    expect(repository.listUnsent).toHaveBeenCalledWith(
      NOW,
      at("2026-03-12T23:30:00Z"),
    );
    // NOW is 20:30 the day before: a notice still undelivered at 10:00 is useless.
    expect(sender.send).toHaveBeenCalledWith(
      device,
      {
        title: "Mañana tenés turno",
        body: "Corte con Juan a las 10:00",
        url: "/reserva/tok_1",
      },
      { ttlSeconds: 13.5 * 3600 },
    );
    // Claimed BEFORE the push: an overlapping run cannot send it again.
    expect(repository.claim).toHaveBeenCalledWith("b-r1", "r1", NOW);
    expect(repository.claim.mock.invocationCallOrder[0]).toBeLessThan(
      sender.send.mock.invocationCallOrder[0] ?? 0,
    );
    expect(repository.release).not.toHaveBeenCalled();
    expect(result).toEqual({ sent: 1, dropped: 0, failed: 0, unconfirmed: 0 });
  });

  it('keeps a reminder push at most one day, so a late phone never reads a stale "Mañana"', async () => {
    const { service, repository, sender } = createTestService();
    // Tomorrow 22:00 local, 25.5 h after the 20:30 run.
    repository.listUnsent.mockResolvedValue([
      due({ startsAt: at("2026-03-12T01:00:00Z") }),
    ]);
    repository.claim.mockResolvedValue(true);
    sender.send.mockResolvedValue({ ok: true });

    await service.sendDue();

    expect(sender.send).toHaveBeenCalledWith(
      device,
      expect.objectContaining({ title: "Mañana tenés turno" }),
      { ttlSeconds: 24 * 3600 },
    );
  });

  it("titles a reminder for later today, booked at any time, as today's", async () => {
    const { service, repository, sender } = createTestService();
    // Today 23:00 local (already tomorrow in UTC), 2 h 30 min after the run.
    repository.listUnsent.mockResolvedValue([
      due({ startsAt: at("2026-03-11T02:00:00Z") }),
    ]);
    repository.claim.mockResolvedValue(true);
    sender.send.mockResolvedValue({ ok: true });

    expect(await service.sendDue()).toMatchObject({ sent: 1 });
    expect(sender.send).toHaveBeenCalledWith(
      device,
      {
        title: "Hoy tenés turno",
        body: "Corte con Juan a las 23:00",
        url: "/reserva/tok_1",
      },
      // Same day: it must not reach a phone that comes online after 23:00.
      { ttlSeconds: 2.5 * 3600 },
    );
  });

  it("skips bookings less than 2 h away and the day after tomorrow, in the account zone", async () => {
    const { service, repository, sender } = createTestService();
    repository.listUnsent.mockResolvedValue([
      // Today 21:45 local: less than 2 h after the 20:00 run.
      due({ id: "today", startsAt: at("2026-03-11T00:45:00Z") }),
      // The day after tomorrow 00:30 local.
      due({ id: "later", startsAt: at("2026-03-12T03:30:00Z") }),
    ]);

    expect(await service.sendDue()).toEqual({
      sent: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
    });
    expect(sender.send).not.toHaveBeenCalled();
    expect(repository.claim).not.toHaveBeenCalled();
  });

  it("sends nothing for an expired account (S5): it stays in the barber's list", async () => {
    const { service, repository, sender } = createTestService();
    repository.listUnsent.mockResolvedValue([
      due({ accessStatus: "suspended" }),
    ]);

    const result = await service.sendDue();

    expect(repository.claim).not.toHaveBeenCalled();
    expect(repository.drop).not.toHaveBeenCalled();
    expect(sender.send).not.toHaveBeenCalled();
    expect(result).toMatchObject({ sent: 0, failed: 0, dropped: 0 });
  });

  it("sends nothing for a booking already reminded (another run, or WhatsApp)", async () => {
    const { service, repository, sender } = createTestService();
    repository.listUnsent.mockResolvedValue([due()]);
    repository.claim.mockResolvedValue(false);

    expect(await service.sendDue()).toEqual({
      sent: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
    });
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("releases the claim and deletes the device of any failed push, so it falls into the WhatsApp list", async () => {
    const { service, repository, sender, log } = createTestService();
    repository.listUnsent.mockResolvedValue([
      due({ id: "gone" }),
      due({ id: "flaky" }),
      due({ id: "ok", serviceName: null }),
    ]);
    repository.claim.mockResolvedValue(true);
    sender.send
      .mockResolvedValueOnce({ ok: false, gone: true, error: "status 410" })
      .mockResolvedValueOnce({ ok: false, gone: false, error: "status 500" })
      .mockResolvedValueOnce({ ok: true });

    const result = await service.sendDue();

    expect(result).toEqual({ sent: 1, dropped: 1, failed: 1, unconfirmed: 0 });
    expect(repository.release).toHaveBeenCalledTimes(2);
    expect(repository.release).toHaveBeenCalledWith("b-gone", "gone");
    expect(repository.release).toHaveBeenCalledWith("b-flaky", "flaky");
    expect(sender.send).toHaveBeenLastCalledWith(
      device,
      expect.objectContaining({ body: "Turno con Juan a las 10:00" }),
      { ttlSeconds: 13.5 * 3600 },
    );
    expect(log).toHaveBeenCalledWith("reminder: send failed", "status 500");
  });

  it("counts a failed claim as failed, sends nothing, and keeps going", async () => {
    const { service, repository, sender } = createTestService();
    repository.listUnsent.mockResolvedValue([
      due({ id: "a" }),
      due({ id: "b" }),
    ]);
    repository.claim
      .mockRejectedValueOnce(new Error("db down"))
      .mockResolvedValueOnce(true);
    sender.send.mockResolvedValue({ ok: true });

    expect(await service.sendDue()).toEqual({
      sent: 1,
      dropped: 0,
      failed: 1,
      unconfirmed: 0,
    });
    expect(sender.send).toHaveBeenCalledTimes(1);
  });

  it("treats a throwing sender as a failed push: releases it, never throws", async () => {
    const { service, repository, sender, log } = createTestService();
    repository.listUnsent.mockResolvedValue([due({ id: "throws" })]);
    repository.claim.mockResolvedValue(true);
    sender.send.mockRejectedValue(new Error("boom"));

    expect(await service.sendDue()).toEqual({
      sent: 0,
      dropped: 0,
      failed: 1,
      unconfirmed: 0,
    });
    expect(repository.release).toHaveBeenCalledWith("b-throws", "throws");
    expect(log).toHaveBeenCalledWith("reminder: send failed", "boom");
  });

  it("drops a reminder whose account zone is invalid and sends the rest", async () => {
    const { service, repository, sender, log } = createTestService();
    repository.listUnsent.mockResolvedValue([
      due({ id: "bad-zone", timezone: "Not/AZone" }),
      due({ id: "ok" }),
    ]);
    repository.claim.mockResolvedValue(true);
    sender.send.mockResolvedValue({ ok: true });

    expect(await service.sendDue()).toEqual({
      sent: 1,
      dropped: 0,
      failed: 1,
      unconfirmed: 0,
    });
    expect(repository.claim).toHaveBeenCalledTimes(1);
    expect(repository.claim).toHaveBeenCalledWith("b-ok", "ok", NOW);
    expect(repository.drop).toHaveBeenCalledWith("bad-zone");
    expect(log).toHaveBeenCalledWith(
      "reminder: dropped, invalid time zone",
      expect.any(Error),
    );
  });

  it("keeps going when releasing a failed reminder fails too", async () => {
    const { service, repository, sender, log } = createTestService();
    repository.listUnsent.mockResolvedValue([
      due({ id: "a" }),
      due({ id: "b" }),
    ]);
    repository.claim.mockResolvedValue(true);
    sender.send
      .mockResolvedValueOnce({ ok: false, gone: false, error: "status 500" })
      .mockResolvedValueOnce({ ok: true });
    repository.release.mockRejectedValue(new Error("db down"));

    expect(await service.sendDue()).toEqual({
      sent: 1,
      dropped: 0,
      failed: 1,
      unconfirmed: 0,
    });
    expect(log).toHaveBeenCalledWith(
      "reminder: could not release a failed reminder",
      expect.any(Error),
    );
  });

  it("sends nothing without VAPID keys", async () => {
    const { service, repository } = createTestService({ sender: false });

    expect(await service.sendDue()).toEqual({
      sent: 0,
      dropped: 0,
      failed: 0,
      unconfirmed: 0,
    });
    expect(repository.listUnsent).not.toHaveBeenCalled();
  });
});

describe("reminderDue: when the hourly cron reminds a booking", () => {
  // Buenos Aires is UTC-3: local hour h on 2026-03-10 is (h + 3):00Z.
  const local = (day: number, h: number, m = 0) =>
    new Date(Date.UTC(2026, 2, day, h + 3, m));
  const due = (startsAt: Date, current: Date) =>
    reminderDue(startsAt, "America/Argentina/Buenos_Aires", current);

  it("reminds tomorrow's bookings from 10:00 to 21:00 the day before", () => {
    const tomorrow = local(11, 9);
    expect(due(tomorrow, local(10, 9, 30))).toBeNull();
    expect(due(tomorrow, local(10, 10))).toBe("tomorrow");
    expect(due(tomorrow, local(10, 20, 59))).toBe("tomorrow");
    expect(due(tomorrow, local(10, 21))).toBeNull();
  });

  it("reminds today's bookings from 09:00 to 21:00 when they are at least 2 h away", () => {
    expect(due(local(10, 12), local(10, 8))).toBeNull();
    expect(due(local(10, 12), local(10, 9))).toBe("today");
    expect(due(local(10, 11, 59), local(10, 10))).toBeNull();
    expect(due(local(10, 23), local(10, 21))).toBeNull();
    expect(due(local(10, 9), local(10, 10))).toBeNull();
  });

  it("counts the 2 h from the top of the hour, so a run seconds late still reminds an on-the-hour booking", () => {
    const lateRun = new Date(local(10, 9).getTime() + 35_000);
    expect(due(local(10, 11), lateRun)).toBe("today");
    expect(due(local(10, 10, 59), lateRun)).toBeNull();
  });

  it("never reminds a booking two or more days ahead", () => {
    expect(due(local(12, 10), local(10, 12))).toBeNull();
  });
});

describe("reminderWindowLeft: whether a later hourly run still reminds a booking", () => {
  const local = (day: number, h: number, m = 0) =>
    new Date(Date.UTC(2026, 2, day, h + 3, m));
  const left = (startsAt: Date, current: Date) =>
    reminderWindowLeft(startsAt, "America/Argentina/Buenos_Aires", current);

  it("is false for a late-evening booking for early tomorrow: quiet until 09:00, then under 2 h", () => {
    expect(left(local(11, 10, 30), local(10, 20, 5))).toBe(false);
    expect(left(local(11, 11), local(10, 20, 5))).toBe(true);
  });

  it("is false for a same-day booking under 2 h from every later run", () => {
    expect(left(local(10, 17, 30), local(10, 15, 10))).toBe(false);
    expect(left(local(10, 18), local(10, 15, 10))).toBe(true);
  });

  it("is true for tomorrow's booking before the 10:00 run, and two or more days ahead", () => {
    expect(left(local(11, 10), local(10, 9, 30))).toBe(true);
    expect(left(local(20, 8), local(10, 22))).toBe(true);
  });

  it("is false once the booking has started", () => {
    expect(left(local(10, 9), local(10, 12))).toBe(false);
  });

  it("counts the current hour's run during its first 5 minutes: the cron may not have run yet", () => {
    // The 09:00 run reminds an 11:00 booking (2 h from the top of the hour).
    expect(left(local(10, 11), local(10, 9, 0))).toBe(true);
    expect(left(local(10, 11), local(10, 9, 4))).toBe(true);
    expect(left(local(10, 11), local(10, 9, 5))).toBe(false);
  });
});
