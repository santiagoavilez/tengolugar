import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UnconfirmedSendError } from "../../../lib/unconfirmed-send-error";
import { DEMO_WAITLIST_PHONES } from "../../demo/demo-seed";
import { createWaitlistService, withinBudget } from "../waitlist.service";

const BA = "America/Argentina/Buenos_Aires";
// Monday 2026-11-09 09:00 in Buenos Aires (UTC-3).
const NOW = new Date("2026-11-09T12:00:00Z");
const HOUR = 3_600_000;
const DEVICE = { endpoint: "https://push/1", p256dh: "k", auth: "a" };

const PROFILE = {
  accountId: "acc_1",
  professionalId: "pro_1",
  name: "Santi",
  slug: "santi",
  timezone: BA,
  clerkUserId: "user_1",
  accessStatus: "active",
  accessUntil: new Date("2999-01-01T00:00:00Z"),
  plan: "pro",
};
const PRO = {
  name: "Santi",
  slug: "santi",
  timezone: BA,
  accessStatus: "active",
  accessUntil: new Date("2999-01-01T00:00:00Z"),
  plan: "pro",
};

const createTestService = (withSender = true) => {
  const repository = {
    findProfile: vi.fn(),
    findProfessional: vi.fn(),
    upsertEntry: vi.fn().mockResolvedValue({ id: "w_1" }),
    listOpen: vi.fn(),
    claimNotice: vi.fn(),
    releasePush: vi.fn(),
    listFreedSlots: vi.fn(),
    listNotices: vi.fn(),
    listOpenWithoutPush: vi.fn(),
    findOpenEntry: vi.fn(),
    markBooked: vi.fn(),
    expireDue: vi.fn(),
    isSlotTaken: vi.fn().mockResolvedValue(false),
  };
  const sender = { send: vi.fn() };
  const log = vi.fn();
  const phoneProof = vi.fn().mockResolvedValue("proven");
  const service = createWaitlistService({
    repository,
    sender: withSender ? sender : null,
    phoneProof,
    now: () => NOW,
    log,
  });
  return { service, repository, sender, log, phoneProof };
};

const join = {
  slug: "santi",
  clientName: "Ana",
  clientPhone: "5492984123456",
  preferredBand: "any" as const,
};

describe("waitlist service: join", () => {
  beforeEach(() => vi.resetAllMocks());

  it("keeps a dated entry until the end of that day, in the account zone", async () => {
    const { service, repository } = createTestService();
    repository.findProfile.mockResolvedValue(PROFILE);

    await service.join({
      ...join,
      preferredDate: "2026-11-12",
      preferredBand: "afternoon",
      device: DEVICE,
    });

    expect(repository.upsertEntry).toHaveBeenCalledWith(
      {
        accountId: "acc_1",
        professionalId: "pro_1",
        clientName: "Ana",
        clientPhone: "5492984123456",
        preferredDate: "2026-11-12",
        preferredBand: "afternoon",
        device: DEVICE,
        // Midnight starting the 13th in Buenos Aires.
        expiresAt: new Date("2026-11-13T03:00:00Z"),
      },
      { replace: true },
    );
  });

  it("keeps an any-day entry for 7 days", async () => {
    const { service, repository } = createTestService();
    repository.findProfile.mockResolvedValue(PROFILE);

    await service.join({ ...join, preferredDate: null });

    expect(repository.upsertEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        preferredDate: null,
        device: null,
        expiresAt: new Date(NOW.getTime() + 7 * 24 * HOUR),
      }),
      { replace: true },
    );
  });

  it("refuses an unknown barber, a past day and a day too far ahead", async () => {
    const { service, repository } = createTestService();
    repository.findProfile.mockResolvedValue(null);
    await expect(
      service.join({ ...join, preferredDate: null }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    repository.findProfile.mockResolvedValue(PROFILE);
    await expect(
      service.join({ ...join, preferredDate: "2026-11-08" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      service.join({ ...join, preferredDate: "2027-01-09" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(repository.upsertEntry).not.toHaveBeenCalled();
  });

  it("refuses to join the list of an expired account (S4)", async () => {
    const { service, repository } = createTestService();
    repository.findProfile.mockResolvedValue({
      ...PROFILE,
      accessStatus: "suspended",
    });

    await expect(
      service.join({ ...join, preferredDate: null }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Agenda no disponible por el momento, contactá al negocio",
    });
    expect(repository.upsertEntry).not.toHaveBeenCalled();
  });

  it("refuses a push device when push is not configured", async () => {
    const { service, repository } = createTestService(false);
    repository.findProfile.mockResolvedValue(PROFILE);

    await expect(
      service.join({ ...join, preferredDate: null, device: DEVICE }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(repository.upsertEntry).not.toHaveBeenCalled();
  });

  it("refuses a phone without a valid proof, so nobody can rename or redirect another client's entry", async () => {
    const { service, repository, phoneProof } = createTestService();
    repository.findProfile.mockResolvedValue(PROFILE);
    phoneProof.mockResolvedValue("missing");

    await expect(
      service.join({
        ...join,
        preferredDate: null,
        proofToken: "t".repeat(43),
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Verificá tu WhatsApp con un código para anotarte.",
    });
    expect(phoneProof).toHaveBeenCalledWith(
      { accountId: "acc_1", clerkUserId: "user_1", plan: "pro" },
      "5492984123456",
      "t".repeat(43),
    );
    expect(repository.upsertEntry).not.toHaveBeenCalled();
  });

  it("joins without a code (WhatsApp messages spent) only by inserting, never replacing an open entry", async () => {
    const { service, repository, phoneProof } = createTestService();
    repository.findProfile.mockResolvedValue(PROFILE);
    phoneProof.mockResolvedValue("code_free");
    repository.upsertEntry.mockResolvedValue({ id: "w_1" });

    await expect(
      service.join({ ...join, preferredDate: null }),
    ).resolves.toEqual({ ok: true });
    // Insert-only in one statement: no read-then-write window to race.
    expect(repository.upsertEntry).toHaveBeenCalledWith(
      expect.objectContaining({ clientPhone: "5492984123456" }),
      { replace: false },
    );

    // The phone already had an open entry: nothing was written.
    repository.upsertEntry.mockResolvedValue(null);
    await expect(
      service.join({ ...join, preferredDate: null }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Ya estás anotado en la lista de espera con este WhatsApp.",
    });
  });

  it("joins with a proven phone", async () => {
    const { service, repository, phoneProof } = createTestService();
    repository.findProfile.mockResolvedValue(PROFILE);

    await expect(
      service.join({
        ...join,
        preferredDate: null,
        proofToken: "t".repeat(43),
      }),
    ).resolves.toEqual({ ok: true });
    expect(phoneProof).toHaveBeenCalledOnce();
    // A proven phone replaces its own entry (new name, preferences, device).
    expect(repository.upsertEntry).toHaveBeenCalledWith(
      expect.objectContaining({ clientPhone: "5492984123456" }),
      { replace: true },
    );
    expect(repository.upsertEntry).toHaveBeenCalledOnce();
  });
});

describe("waitlist service: onSlotFreed", () => {
  beforeEach(() => vi.resetAllMocks());

  // Tuesday 10:00 local: a morning slot.
  const slot = {
    accountId: "acc_1",
    professionalId: "pro_1",
    startsAt: new Date("2026-11-10T13:00:00Z"),
  };
  const entry = (id: string, over = {}) => ({
    id,
    clientName: "Ana",
    clientPhone: "549",
    preferredBand: "any",
    ...DEVICE,
    ...over,
  });

  it("tells nobody when the account is expired: the slot cannot be booked", async () => {
    const { service, repository, sender } = createTestService();
    repository.findProfessional.mockResolvedValue({
      ...PRO,
      accessStatus: "suspended",
    });
    repository.listOpen.mockResolvedValue([entry("e1")]);

    await service.onSlotFreed(slot);

    expect(repository.listOpen).not.toHaveBeenCalled();
    expect(repository.claimNotice).not.toHaveBeenCalled();
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("tells nobody when someone already took the slot again", async () => {
    const { service, repository, sender } = createTestService();
    repository.findProfessional.mockResolvedValue(PRO);
    repository.listOpen.mockResolvedValue([entry("e1")]);
    repository.isSlotTaken.mockResolvedValue(true);

    await service.onSlotFreed(slot);

    expect(repository.isSlotTaken).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      slot.startsAt,
      NOW,
    );
    expect(repository.claimNotice).not.toHaveBeenCalled();
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("pushes the matching clients once, with the day, time and a link to book it", async () => {
    const { service, repository, sender } = createTestService();
    repository.findProfessional.mockResolvedValue(PRO);
    repository.listOpen.mockResolvedValue([
      entry("e1"),
      entry("e2", { preferredBand: "afternoon" }),
      entry("e3", { endpoint: null, p256dh: null, auth: null }),
      entry("e4", { preferredBand: "morning" }),
    ]);
    // e4 was already told about this slot.
    repository.claimNotice.mockImplementation((_a: string, id: string) =>
      Promise.resolve(id !== "e4"),
    );
    sender.send.mockResolvedValue({ ok: true });

    await service.onSlotFreed(slot);

    expect(repository.listOpen).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "2026-11-10",
      NOW,
    );
    expect(repository.claimNotice).toHaveBeenCalledTimes(2);
    expect(repository.claimNotice).toHaveBeenCalledWith(
      "acc_1",
      "e1",
      slot.startsAt,
      "push",
      NOW,
    );
    expect(sender.send).toHaveBeenCalledTimes(1);
    expect(sender.send).toHaveBeenCalledWith(DEVICE, {
      title: "Se liberó un turno",
      body: "Se liberó un turno martes 10/11 10:00 con Santi",
      url: "/santi?fecha=2026-11-10&hora=10:00",
    });
  });

  it("offers nothing that starts within 2 hours", async () => {
    const { service, repository } = createTestService();

    await service.onSlotFreed({
      ...slot,
      startsAt: new Date(NOW.getTime() + 2 * HOUR),
    });

    expect(repository.listOpen).not.toHaveBeenCalled();
  });

  it("keeps the claim of a push that timed out, so the barber's list does not offer it again", async () => {
    const { service, repository, sender, log } = createTestService();
    repository.findProfessional.mockResolvedValue(PRO);
    repository.listOpen.mockResolvedValue([entry("e1")]);
    repository.claimNotice.mockResolvedValue(true);
    sender.send.mockRejectedValueOnce(
      new UnconfirmedSendError("Push", "push exceeded 3000ms"),
    );

    await expect(service.onSlotFreed(slot)).resolves.toBeUndefined();

    expect(repository.releasePush).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith(
      "waitlist: push unconfirmed, kept as sent",
      expect.any(UnconfirmedSendError),
    );
  });

  it("hands a failed push to the barber's list and never throws", async () => {
    const { service, repository, sender, log } = createTestService();
    repository.findProfessional.mockResolvedValue(PRO);
    repository.listOpen.mockResolvedValue([entry("e1"), entry("e2")]);
    repository.claimNotice.mockResolvedValue(true);
    sender.send
      .mockResolvedValueOnce({ ok: false, gone: true, error: "410" })
      .mockRejectedValueOnce(new Error("boom"));
    repository.releasePush.mockRejectedValueOnce(new Error("db down"));

    await expect(service.onSlotFreed(slot)).resolves.toBeUndefined();

    expect(repository.releasePush).toHaveBeenCalledWith("e1", slot.startsAt);
    expect(repository.releasePush).toHaveBeenCalledWith("e2", slot.startsAt);
    expect(log).toHaveBeenCalledWith(
      "waitlist: could not release a failed push",
      expect.any(Error),
    );

    repository.findProfessional.mockRejectedValue(new Error("db down"));
    await expect(service.onSlotFreed(slot)).resolves.toBeUndefined();
  });
});

describe("waitlist service: pending", () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => vi.unstubAllEnvs());

  it("offers no invitations for an expired account: the slot cannot be booked", async () => {
    const { service, repository } = createTestService();
    repository.findProfessional.mockResolvedValue({
      ...PRO,
      accessStatus: "suspended",
    });
    repository.listFreedSlots.mockResolvedValue([
      { startsAt: new Date("2026-11-10T13:00:00Z") },
    ]);
    repository.listOpenWithoutPush.mockResolvedValue([
      {
        id: "e1",
        clientName: "Ana",
        clientPhone: "549",
        preferredDate: null,
        preferredBand: "any",
      },
    ]);
    repository.listNotices.mockResolvedValue([]);

    const result = await service.pending("acc_1", "pro_1");

    expect(result).toEqual({
      timezone: BA,
      professionalName: "Santi",
      items: [],
    });
    expect(repository.listFreedSlots).not.toHaveBeenCalled();
  });

  it("pairs each still-free slot with the matching clients without push not yet told", async () => {
    const { service, repository } = createTestService();
    repository.findProfessional.mockResolvedValue(PRO);
    // Tuesday 10:00 (morning) and Wednesday 17:00 (afternoon), local.
    const tue = new Date("2026-11-10T13:00:00Z");
    const wed = new Date("2026-11-11T20:00:00Z");
    repository.listFreedSlots.mockResolvedValue([
      { startsAt: wed },
      { startsAt: tue },
    ]);
    const e = (id: string, preferredDate: string | null, band: string) => ({
      id,
      clientName: id,
      clientPhone: "549",
      preferredDate,
      preferredBand: band,
    });
    repository.listOpenWithoutPush.mockResolvedValue([
      e("any", null, "any"),
      e("tueAfternoon", "2026-11-10", "afternoon"),
      e("wed", "2026-11-11", "any"),
    ]);
    repository.listNotices.mockResolvedValue([
      { entryId: "any", startsAt: wed },
    ]);

    const result = await service.pending("acc_1", "pro_1");

    expect(repository.listFreedSlots).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      new Date(NOW.getTime() + 2 * HOUR),
      NOW,
    );
    expect(result).toEqual({
      timezone: BA,
      professionalName: "Santi",
      items: [
        {
          entryId: "any",
          clientName: "any",
          clientPhone: "549",
          startsAt: tue,
          bookingUrl: "/santi?fecha=2026-11-10&hora=10:00",
        },
        {
          entryId: "wed",
          clientName: "wed",
          clientPhone: "549",
          startsAt: wed,
          bookingUrl: "/santi?fecha=2026-11-11&hora=17:00",
        },
      ],
    });
  });

  it.each([
    ["seeded", DEMO_WAITLIST_PHONES[0], DEMO_WAITLIST_PHONES[0]],
    ["visitor", "5492984123456", "549298412••••"],
    ["non-demo", "5492984123456", "5492984123456"],
  ])(
    "%s phone visibility follows demo privacy",
    async (kind, phone, expected) => {
      vi.stubEnv("DEMO_CLERK_USER_ID", "user_demo");
      const { service, repository } = createTestService();
      repository.findProfessional.mockResolvedValue(PRO);
      repository.listFreedSlots.mockResolvedValue([
        { startsAt: new Date("2026-11-10T13:00:00Z") },
      ]);
      repository.listOpenWithoutPush.mockResolvedValue([
        {
          id: "e1",
          clientName: "Visitor",
          clientPhone: phone,
          preferredDate: null,
          preferredBand: "any",
        },
      ]);
      repository.listNotices.mockResolvedValue([]);

      const result = await service.pending(
        "acc_1",
        "pro_1",
        kind === "non-demo" ? "another_user" : "user_demo",
      );

      expect(result.items[0]?.clientPhone).toBe(expected);
    },
  );
});

describe("waitlist service: markNotified, onBooked, expireDue", () => {
  beforeEach(() => vi.resetAllMocks());

  it("records the barber's WhatsApp only for their own open entry", async () => {
    const { service, repository } = createTestService();
    const at = new Date("2026-11-10T13:00:00Z");
    repository.findOpenEntry.mockResolvedValue({ id: "e1" });

    await service.markNotified("acc_1", "pro_1", "e1", at);
    expect(repository.findOpenEntry).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "e1",
    );
    expect(repository.claimNotice).toHaveBeenCalledWith(
      "acc_1",
      "e1",
      at,
      "whatsapp_manual",
      NOW,
    );

    repository.findOpenEntry.mockResolvedValue(null);
    await expect(
      service.markNotified("acc_1", "pro_1", "e2", at),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(repository.claimNotice).toHaveBeenCalledTimes(1);
  });

  it("closes the entry of a client who booked, and never fails the booking", async () => {
    const { service, repository, log } = createTestService();

    await service.onBooked("pro_1", "5492984123456");
    expect(repository.markBooked).toHaveBeenCalledWith(
      "pro_1",
      "5492984123456",
    );

    await service.onBooked("pro_1", null);
    expect(repository.markBooked).toHaveBeenCalledTimes(1);

    repository.markBooked.mockRejectedValue(new Error("db down"));
    await expect(service.onBooked("pro_1", "549")).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
  });

  it("expires the due entries at the current time", async () => {
    const { service, repository } = createTestService();
    repository.expireDue.mockResolvedValue(3);

    await expect(service.expireDue()).resolves.toBe(3);
    expect(repository.expireDue).toHaveBeenCalledWith(NOW);
  });
});

describe("withinBudget", () => {
  it("answers when the work ends, or at the budget if it hangs, and never rejects", async () => {
    vi.useFakeTimers();
    try {
      let done = false;
      const hanging = withinBudget(new Promise(() => undefined), 3500).then(
        () => (done = true),
      );
      await vi.advanceTimersByTimeAsync(3499);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await hanging;
      expect(done).toBe(true);

      await expect(
        withinBudget(Promise.reject(new Error("boom")), 3500),
      ).resolves.toBeUndefined();
      await expect(
        withinBudget(Promise.resolve(), 3500),
      ).resolves.toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});
