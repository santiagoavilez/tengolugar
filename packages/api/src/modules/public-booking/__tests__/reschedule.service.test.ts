import { describe, expect, it, vi } from "vitest";

import { ScheduleConflictError } from "@acme/db";

import { verifiedPhonePort } from "../../../testing/phone-verification-port-fake";
import { BookingChangedError } from "../public-booking.repository";
import { createPublicBookingService } from "../public-booking.service";

const NOW = new Date("2026-11-05T12:00:00Z");
const start = new Date("2026-11-09T13:00:00Z");
const next = new Date("2026-11-09T14:00:00Z");
const token = "t".repeat(43);

const setup = (hours = 0, startsAt = start) => {
  const row = {
    booking: {
      id: "old",
      accountId: "a",
      professionalId: "p",
      serviceId: "s",
      kind: "appointment",
      status: "confirmed",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 1_800_000),
      clientName: "Juan",
      clientPhone: "5492984111222",
      accessToken: token,
      holdExpiresAt: null,
      locationName: "Centro",
      locationAddress: "Roca 123",
    },
    cancellationWindowHours: hours,
    timezone: "America/Argentina/Buenos_Aires",
    service: { name: "Corte", durationMin: 30, price: 8000 },
    professional: { name: "Manuel", slug: "manuel", whatsapp: null },
  };
  const repository = {
    findByToken: vi.fn().mockResolvedValue(row),
    listActiveSlugs: vi.fn(),
    findProfile: vi.fn().mockResolvedValue({
      professional: { id: "p", accountId: "a", minLeadMinutes: 30 },
      account: {
        timezone: row.timezone,
        slotStepMin: 30,
        accessStatus: "active",
        accessUntil: new Date("2999-01-01T00:00:00Z"),
      },
    }),
    findService: vi
      .fn()
      .mockResolvedValue({ id: "s", isActive: true, ...row.service }),
    listActiveServices: vi.fn(),
    listExceptions: vi.fn().mockResolvedValue([]),
    listWeekly: vi
      .fn()
      .mockResolvedValue([{ dayOfWeek: 1, startMinute: 540, endMinute: 780 }]),
    listBookings: vi.fn().mockResolvedValue([{ booking: row.booking }]),
    insertWithPhoneLimit: vi.fn(),
    findActiveSlotBooking: vi.fn(),
    markCancelledByClient: vi.fn().mockResolvedValue({ id: "old" }),
    replaceBooking: vi.fn().mockResolvedValue({ id: "new" }),
    recordDepositProof: vi.fn(),
    recordLateDepositProof: vi.fn(),
    listWeek: vi.fn().mockResolvedValue([]),
    listPhotos: vi.fn().mockResolvedValue([]),
  };
  const recordNotice = vi.fn().mockResolvedValue(undefined);
  const notifyBarber = vi.fn().mockResolvedValue(undefined);
  const waitlist = {
    onSlotFreed: vi.fn().mockResolvedValue(undefined),
    onBooked: vi.fn().mockResolvedValue(undefined),
  };
  const service = createPublicBookingService({
    phoneVerification: verifiedPhonePort(),
    repository,
    now: () => NOW,
    recordNotice,
    notifyBarber,
    waitlist,
  });
  return { service, repository, row, recordNotice, notifyBarber, waitlist };
};

describe("client cancellation window and reschedule", () => {
  it.each([0, 1, 24])(
    "allows exactly the %s-hour boundary, but never a started booking",
    async (hours) => {
      const startsAt = new Date(NOW.getTime() + Math.max(hours * 3_600_000, 1));
      const { service, repository } = setup(hours, startsAt);
      expect(await service.get(token)).toMatchObject({
        isUpcoming: true,
        canCancel: true,
        canReschedule: true,
        cancellationWindowHours: hours,
      });
      await service.cancel(token);
      expect(repository.markCancelledByClient).toHaveBeenCalled();
      expect(await setup(0, NOW).service.get(token)).toMatchObject({
        isUpcoming: false,
        canCancel: false,
      });
    },
  );

  it("keeps a future booking visible inside the window and refuses both mutations", async () => {
    const { service, repository } = setup(
      24,
      new Date(NOW.getTime() + 86_400_000 - 1),
    );
    expect(await service.get(token)).toMatchObject({
      isUpcoming: true,
      canCancel: false,
      canReschedule: false,
    });
    for (const operation of [
      () => service.cancel(token),
      () => service.reschedule({ token, startsAt: next }),
    ]) {
      await expect(operation()).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: expect.stringContaining("24 h antes"),
      });
    }
    expect(repository.markCancelledByClient).not.toHaveBeenCalled();
    expect(repository.replaceBooking).not.toHaveBeenCalled();
  });

  it("an expired account offers no new time and refuses to move the booking", async () => {
    const { service, repository } = setup();
    repository.findProfile.mockResolvedValue({
      professional: { id: "p", accountId: "a", minLeadMinutes: 30 },
      account: {
        timezone: "America/Argentina/Buenos_Aires",
        slotStepMin: 30,
        accessStatus: "suspended",
        accessUntil: new Date("2999-01-01T00:00:00Z"),
      },
    });

    expect((await service.rescheduleSlots(token, "2026-11-09")).slots).toEqual(
      [],
    );
    await expect(
      service.reschedule({ token, startsAt: next }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(repository.replaceBooking).not.toHaveBeenCalled();
  });

  it("offers the same service's slots excluding its own old booking", async () => {
    const { service, repository } = setup();
    const result = await service.rescheduleSlots(token, "2026-11-09");
    expect(
      result.slots.some((s) => s.startsAt.getTime() === start.getTime()),
    ).toBe(true);
    expect(repository.findService).toHaveBeenCalledWith("a", "p", "s");
  });

  it.each([
    { lead: 9, deadlineLead: 5 },
    { lead: 30, deadlineLead: 30 },
  ])(
    "hides and rejects an unpaid slot at lead $lead with deadline $deadlineLead",
    async ({ lead, deadlineLead }) => {
      const { service, repository, row } = setup();
      const startsAt = new Date(NOW.getTime() + lead * 60_000);
      Object.assign(row.booking, {
        status: "pending_deposit",
        holdExpiresAt: new Date(NOW.getTime() + deadlineLead * 60_000),
      });
      repository.findProfile.mockResolvedValue({
        professional: { id: "p", accountId: "a", minLeadMinutes: 0 },
        account: {
          timezone: row.timezone,
          slotStepMin: 1,
          accessStatus: "active",
          accessUntil: new Date("2999-01-01T00:00:00Z"),
        },
      });
      repository.listWeekly.mockResolvedValue([
        { dayOfWeek: 4, startMinute: 540, endMinute: 780 },
      ]);

      const slots = await service.rescheduleSlots(token, "2026-11-05");
      expect(slots.slots.map((slot) => slot.startsAt)).not.toContainEqual(
        startsAt,
      );
      expect(slots.slots.map((slot) => slot.startsAt)).toContainEqual(
        new Date(NOW.getTime() + Math.max(10, deadlineLead + 1) * 60_000),
      );
      await expect(
        service.reschedule({ token, startsAt }),
      ).rejects.toMatchObject({
        code: "CONFLICT",
      });
      expect(repository.replaceBooking).not.toHaveBeenCalled();
    },
  );

  it.each([
    { booked: 7000, kept: 7000 },
    // A booking from before prices were stored takes the current one.
    { booked: null, kept: 8000 },
  ])(
    "keeps the price the client booked at ($booked -> $kept)",
    async ({ booked, kept }) => {
      const { service, repository, row } = setup();
      Object.assign(row.booking, { price: booked });
      await service.reschedule({ token, startsAt: next });
      expect(repository.replaceBooking).toHaveBeenCalledWith(
        "a",
        "p",
        "old",
        expect.objectContaining({ price: kept }),
        NOW,
        NOW,
      );
    },
  );

  it.each([
    { from: "confirmed", hold: null, amount: null },
    {
      from: "pending_deposit",
      hold: new Date("2026-11-05T13:00:00Z"),
      amount: 5000,
    },
  ])(
    "a new time is not a new deposit: $from carries over (deposit S5)",
    async ({ from, hold, amount }) => {
      const { service, repository, row } = setup();
      Object.assign(row.booking, {
        status: from,
        holdExpiresAt: hold,
        depositAmount: amount,
        depositProofUploadedAt: null,
      });
      await service.reschedule({ token, startsAt: next });
      expect(repository.replaceBooking).toHaveBeenCalledWith(
        "a",
        "p",
        "old",
        expect.objectContaining({
          status: from,
          holdExpiresAt: hold,
          depositAmount: amount,
        }),
        NOW,
        NOW,
      );
    },
  );

  it("atomically replaces using the same token without the new-booking phone cap, then notifies", async () => {
    const { service, repository, recordNotice, notifyBarber, waitlist } =
      setup();
    const result = await service.reschedule({ token, startsAt: next });
    expect(result.accessToken).toBe(token);
    expect(repository.replaceBooking).toHaveBeenCalledWith(
      "a",
      "p",
      "old",
      expect.objectContaining({
        serviceId: "s",
        accessToken: token,
        startsAt: next,
        clientPhone: "5492984111222",
      }),
      NOW,
      NOW,
    );
    expect(repository.insertWithPhoneLimit).not.toHaveBeenCalled();
    // One notice for one client action, saying both times.
    expect(recordNotice).toHaveBeenCalledTimes(1);
    expect(recordNotice).toHaveBeenCalledWith("a", "p", {
      kind: "booking_rescheduled",
      title: "Turno reprogramado",
      body: "Juan · Corte · lun 9/11 10:00 → lun 9/11 11:00",
      url: "/agenda?fecha=2026-11-09",
    });
    expect(notifyBarber).toHaveBeenCalledTimes(1);
    expect(waitlist.onSlotFreed).toHaveBeenCalledWith({
      accountId: "a",
      professionalId: "p",
      startsAt: start,
    });
    expect(repository.replaceBooking.mock.invocationCallOrder[0]).toBeLessThan(
      recordNotice.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("keeps the pay-at-venue decision and its resolution timestamp on a move", async () => {
    const { service, repository, row } = setup();
    Object.assign(row.booking, { payAtVenue: true, depositResolvedAt: NOW });

    await service.reschedule({ token, startsAt: next });

    expect(repository.replaceBooking).toHaveBeenCalledWith(
      "a",
      "p",
      "old",
      expect.objectContaining({ payAtVenue: true, depositResolvedAt: NOW }),
      NOW,
      NOW,
    );
  });

  it("keeps the deposit amount and alias stored at booking time on a move", async () => {
    const { service, repository, row } = setup();
    Object.assign(row.booking, {
      depositAmount: 5000,
      depositAlias: "ana.unas",
    });

    await service.reschedule({ token, startsAt: next });

    expect(repository.replaceBooking).toHaveBeenCalledWith(
      "a",
      "p",
      "old",
      expect.objectContaining({
        depositAmount: 5000,
        depositAlias: "ana.unas",
      }),
      NOW,
      NOW,
    );
  });

  it("does nothing when the client selects the current start", async () => {
    const { service, repository, recordNotice, waitlist } = setup();
    await service.reschedule({ token, startsAt: start });
    expect(repository.replaceBooking).not.toHaveBeenCalled();
    expect(recordNotice).not.toHaveBeenCalled();
    expect(waitlist.onSlotFreed).not.toHaveBeenCalled();
  });

  it.each(["cancelled", "completed", "no_show"])(
    "refuses a %s booking",
    async (status) => {
      const { service, row, repository } = setup();
      row.booking.status = status;
      await expect(
        service.reschedule({ token, startsAt: next }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(repository.replaceBooking).not.toHaveBeenCalled();
    },
  );

  it("rejects expired holds, inactive services, invalid dates and off-grid starts", async () => {
    const { service, repository, row } = setup();
    row.booking.status = "pending_deposit";
    repository.findByToken.mockResolvedValueOnce({
      ...row,
      booking: { ...row.booking, holdExpiresAt: NOW },
    });
    await expect(
      service.reschedule({ token, startsAt: next }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    row.booking.status = "confirmed";
    await expect(
      service.reschedule({ token, startsAt: new Date("2026-11-09T14:10:00Z") }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      service.reschedule({ token, startsAt: new Date("2027-02-01T14:00:00Z") }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    repository.findService.mockResolvedValueOnce(null);
    await expect(
      service.reschedule({ token, startsAt: next }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(repository.replaceBooking).not.toHaveBeenCalled();
  });

  it.each([
    { code: "23P01" },
    new BookingChangedError(),
    new ScheduleConflictError(),
  ])("maps a lost race without side effects", async (error) => {
    const { service, repository, recordNotice, notifyBarber, waitlist } =
      setup();
    repository.replaceBooking.mockRejectedValue(error);
    await expect(
      service.reschedule({ token, startsAt: next }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(recordNotice).not.toHaveBeenCalled();
    expect(notifyBarber).not.toHaveBeenCalled();
    expect(waitlist.onSlotFreed).not.toHaveBeenCalled();
  });

  it("does not offer the old time to the waitlist when the new booking still covers part of it", async () => {
    const { service, repository, row, waitlist } = setup();
    // A 60-minute service on a 30-minute grid: 10:00-11:00 moved to 10:30-11:30.
    row.booking.endsAt = new Date("2026-11-09T14:00:00Z");
    repository.findService.mockResolvedValue({
      id: "s",
      isActive: true,
      name: "Corte",
      durationMin: 60,
      price: 8000,
    });

    await service.reschedule({
      token,
      startsAt: new Date("2026-11-09T13:30:00Z"),
    });

    expect(repository.replaceBooking).toHaveBeenCalled();
    expect(waitlist.onSlotFreed).not.toHaveBeenCalled();
  });

  it.each([
    // 10:00-11:00 moved to 09:00-10:00: ends where the old one starts, so it is free.
    { to: "2026-11-09T12:00:00Z", offered: true },
    // 10:00-11:00 moved to 09:30-10:30: still covers part of it.
    { to: "2026-11-09T12:30:00Z", offered: false },
  ])(
    "moving earlier to $to offers the old time: $offered",
    async ({ to, offered }) => {
      const { service, repository, row, waitlist } = setup();
      row.booking.endsAt = new Date("2026-11-09T14:00:00Z");
      repository.findService.mockResolvedValue({
        id: "s",
        isActive: true,
        name: "Corte",
        durationMin: 60,
        price: 8000,
      });

      await service.reschedule({ token, startsAt: new Date(to) });

      expect(repository.replaceBooking).toHaveBeenCalled();
      expect(waitlist.onSlotFreed).toHaveBeenCalledTimes(offered ? 1 : 0);
    },
  );
});
