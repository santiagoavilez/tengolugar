import { beforeEach, describe, expect, it, vi } from "vitest";

import { ScheduleConflictError } from "@acme/db";

import { UnconfirmedSendError } from "../../../lib/unconfirmed-send-error";
import { createWhatsAppCancellationSender } from "../../../lib/whatsapp-cancellation-sender";
import { DEMO_SEED_PHONES } from "../../demo/demo-seed";
import { createBookingService } from "../booking.service";

const NOW = new Date("2026-11-05T12:00:00Z");
const BA = {
  timezone: "America/Argentina/Buenos_Aires",
  locationName: "Barbería Centro",
  locationAddress: "Roca 123",
};
const iso = (d: Date) => d.toISOString();

const createTestService = (
  deps: Partial<Parameters<typeof createBookingService>[0]> = {},
) => {
  const repository = {
    findAccount: vi.fn(),
    findCancellationNoticeProfile: vi.fn(),
    listWeekly: vi.fn(),
    listExceptions: vi.fn(),
    listBookings: vi.fn(),
    findService: vi.fn(),
    insertBooking: vi.fn(),
    findBooking: vi.fn(),
    markCancelled: vi.fn(),
    claimCancellationNotice: vi.fn(),
    releaseCancellationNotice: vi.fn(),
    markAttendance: vi.fn(),
    listAttendance: vi.fn(),
    listReminderCandidates: vi.fn(),
    markReminderSent: vi.fn(),
    listClients: vi.fn(),
    listClientVisits: vi.fn(),
  };
  const service = createBookingService({ repository, now: () => NOW, ...deps });
  return { service, repository };
};

type Window = [string, string, Date, Date];

describe("booking service: day", () => {
  beforeEach(() => vi.resetAllMocks());

  const setup = (over: Partial<typeof BA> = {}) => {
    const t = createTestService();
    t.repository.findAccount.mockResolvedValue({ ...BA, ...over });
    t.repository.listWeekly.mockResolvedValue([]);
    t.repository.listExceptions.mockResolvedValue([]);
    t.repository.listBookings.mockResolvedValue([]);
    return t;
  };

  it("reads the weekday rows of the local date and returns open ranges as instants", async () => {
    const { service, repository } = setup();
    // 2026-11-09 is a Monday (1); Buenos Aires is UTC-3.
    repository.listWeekly.mockResolvedValue([
      { dayOfWeek: 1, startMinute: 540, endMinute: 780 },
      { dayOfWeek: 1, startMinute: 960, endMinute: 1200 },
    ]);

    const day = await service.day("a", "p", "2026-11-09");

    expect(repository.listWeekly).toHaveBeenCalledWith("a", "p", 1);
    expect(day.timezone).toBe(BA.timezone);
    expect(day.date).toBe("2026-11-09");
    expect(day.openRanges.map((r) => [iso(r.startsAt), iso(r.endsAt)])).toEqual(
      [
        ["2026-11-09T12:00:00.000Z", "2026-11-09T16:00:00.000Z"],
        ["2026-11-09T19:00:00.000Z", "2026-11-09T23:00:00.000Z"],
      ],
    );
  });

  it("queries the local-day window [00:00, next 00:00) in the account zone", async () => {
    const { service, repository } = setup();

    await service.day("a", "p", "2026-11-09");

    const [, , from, to] = repository.listExceptions.mock.calls[0] as Window;
    expect([iso(from), iso(to)]).toEqual([
      "2026-11-09T03:00:00.000Z",
      "2026-11-10T03:00:00.000Z",
    ]);
    expect(repository.listBookings).toHaveBeenCalledWith(
      "a",
      "p",
      from,
      to,
      NOW,
    );
  });

  it("the window is 23h on a Santiago spring-forward day and 25h on fall-back", async () => {
    const hours = async (date: string) => {
      const { service, repository } = setup({ timezone: "America/Santiago" });
      await service.day("a", "p", date);
      const [, , from, to] = repository.listExceptions.mock.calls[0] as Window;
      return (to.getTime() - from.getTime()) / 3_600_000;
    };

    expect(await hours("2026-09-06")).toBe(23);
    expect(await hours("2026-04-04")).toBe(25);
    expect(await hours("2026-07-01")).toBe(24);
  });

  it("subtracts exceptions from the open ranges", async () => {
    const { service, repository } = setup();
    repository.listWeekly.mockResolvedValue([
      { dayOfWeek: 1, startMinute: 540, endMinute: 780 },
    ]);
    // A 10:00-11:00 break splits 09:00-13:00 in two.
    repository.listExceptions.mockResolvedValue([
      {
        id: "e1",
        kind: "break",
        startsAt: new Date("2026-11-09T13:00:00Z"),
        endsAt: new Date("2026-11-09T14:00:00Z"),
        note: null,
      },
    ]);

    const day = await service.day("a", "p", "2026-11-09");

    expect(day.openRanges.map((r) => [iso(r.startsAt), iso(r.endsAt)])).toEqual(
      [
        ["2026-11-09T12:00:00.000Z", "2026-11-09T13:00:00.000Z"],
        ["2026-11-09T14:00:00.000Z", "2026-11-09T16:00:00.000Z"],
      ],
    );
    expect(day.exceptions).toHaveLength(1);
  });

  it("a day-off exception covering the day leaves no open range", async () => {
    const { service, repository } = setup();
    repository.listWeekly.mockResolvedValue([
      { dayOfWeek: 1, startMinute: 540, endMinute: 780 },
    ]);
    repository.listExceptions.mockResolvedValue([
      {
        id: "e1",
        kind: "day_off",
        startsAt: new Date("2026-11-09T03:00:00Z"),
        endsAt: new Date("2026-11-10T03:00:00Z"),
        note: null,
      },
    ]);

    expect((await service.day("a", "p", "2026-11-09")).openRanges).toEqual([]);
  });

  it("maps bookings to a public shape without tokens or deposit data", async () => {
    const { service, repository } = setup();
    repository.listBookings.mockResolvedValue([
      {
        booking: {
          id: "b1",
          kind: "appointment",
          status: "confirmed",
          startsAt: new Date("2026-11-09T13:00:00Z"),
          endsAt: new Date("2026-11-09T13:30:00Z"),
          note: null,
          clientName: "Juan",
          clientPhone: "5492984123456",
          accessToken: "secret",
          depositAmount: 100,
          createdAt: new Date("2026-11-05T12:00:00Z"),
        },
        service: { id: "s1", name: "Corte", durationMin: 30 },
        pushDevice: null,
      },
      {
        booking: {
          id: "b2",
          kind: "block",
          status: "confirmed",
          startsAt: new Date("2026-11-09T15:00:00Z"),
          endsAt: new Date("2026-11-09T16:00:00Z"),
          note: "Trámite",
          clientName: null,
          clientPhone: null,
        },
        service: null,
      },
    ]);

    const { bookings } = await service.day("a", "p", "2026-11-09");

    expect(bookings).toEqual([
      {
        id: "b1",
        kind: "appointment",
        status: "confirmed",
        startsAt: new Date("2026-11-09T13:00:00Z"),
        endsAt: new Date("2026-11-09T13:30:00Z"),
        note: null,
        clientName: "Juan",
        clientPhone: "5492984123456",
        service: { id: "s1", name: "Corte", durationMin: 30 },
        reminder: { state: "pending" },
      },
      expect.objectContaining({ id: "b2", kind: "block", service: null }),
    ]);
    expect(bookings[0]).not.toHaveProperty("accessToken");
  });

  it("summarizes the day: clients, expected income and collected income", async () => {
    const { service, repository } = setup();
    const appointment = (
      id: string,
      status: string,
      startsAt: string,
      price: number | null,
      bookedPrice: number | null = null,
    ) => ({
      booking: {
        id,
        price: bookedPrice,
        kind: "appointment",
        status,
        startsAt: new Date(startsAt),
        endsAt: new Date(new Date(startsAt).getTime() + 30 * 60_000),
        note: null,
        clientName: "Juan",
        clientPhone: null,
        createdAt: new Date("2026-11-01T12:00:00Z"),
      },
      service:
        price === null
          ? null
          : { id: "s1", name: "Corte", durationMin: 30, price },
      pushDevice: null,
    });
    repository.listBookings.mockResolvedValue([
      // Started the previous local day (23:45 BA): belongs to that day.
      appointment("prev", "confirmed", "2026-11-09T02:45:00Z", 9000),
      appointment("b1", "completed", "2026-11-09T13:00:00Z", 8000),
      // Booked at 4500 before the service went up to 5000.
      appointment("b2", "confirmed", "2026-11-09T14:00:00Z", 5000, 4500),
      appointment("b3", "no_show", "2026-11-09T15:00:00Z", 7000),
      appointment("b4", "confirmed", "2026-11-09T16:00:00Z", null),
      {
        booking: {
          id: "blk",
          kind: "block",
          status: "confirmed",
          startsAt: new Date("2026-11-09T17:00:00Z"),
          endsAt: new Date("2026-11-09T18:00:00Z"),
          note: null,
          clientName: null,
          clientPhone: null,
          createdAt: new Date("2026-11-01T12:00:00Z"),
        },
        service: null,
        pushDevice: null,
      },
    ]);

    const { summary } = await service.day("a", "p", "2026-11-09");

    // A no-show is not expected; a missing service counts as a client worth 0.
    expect(summary).toEqual({ clients: 3, expected: 12500, collected: 8000 });
  });

  it("masks a visitor booking phone in the demo day response", async () => {
    vi.stubEnv("DEMO_CLERK_USER_ID", "user_demo");
    try {
      const { service, repository } = setup();
      repository.listBookings.mockResolvedValue([
        {
          booking: {
            id: "visitor-booking",
            kind: "appointment",
            status: "confirmed",
            startsAt: new Date("2026-11-09T13:00:00Z"),
            endsAt: new Date("2026-11-09T13:30:00Z"),
            note: null,
            clientName: "Visitor",
            clientPhone: "5492984123456",
            createdAt: new Date("2026-11-01T13:00:00Z"),
          },
          service: null,
          pushDevice: null,
        },
      ]);

      const result = await service.day("a", "p", "2026-11-09", "user_demo");
      expect(result.bookings[0]).toMatchObject({
        clientName: "Visitor",
        clientPhone: "549298412••••",
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("tells how the reminder went out, or whether push, the barber or nobody is due to send it", async () => {
    const { service, repository } = setup();
    const startsAt = new Date("2026-11-09T13:00:00Z");
    const ahead = (hours: number) =>
      new Date(startsAt.getTime() - hours * 3_600_000);
    const sentAt = new Date("2026-11-08T13:00:00Z");
    const row = (
      id: string,
      over: object,
      pushDevice: string | null = null,
    ) => ({
      booking: {
        id,
        kind: "appointment",
        status: "confirmed",
        startsAt,
        endsAt: new Date("2026-11-09T13:30:00Z"),
        note: null,
        clientName: "Juan",
        clientPhone: "5492984123456",
        createdAt: ahead(72),
        reminderSentAt: null,
        reminderChannel: null,
        ...over,
      },
      service: null,
      pushDevice,
    });
    repository.listBookings.mockResolvedValue([
      row(
        "push-sent",
        { reminderSentAt: sentAt, reminderChannel: "push" },
        "d1",
      ),
      row("manual-sent", {
        reminderSentAt: sentAt,
        reminderChannel: "whatsapp_manual",
      }),
      // A device on, even booked the same day: push goes out (no 48 h rule).
      row("push", { createdAt: ahead(5) }, "d2"),
      row("pending", { createdAt: ahead(48) }),
      // Booked hours before: every booking gets a reminder (no 48 h rule).
      row("late", { createdAt: ahead(3) }),
      // A device on, but an hour away: no run is left, so the barber reminds.
      row(
        "push-too-late",
        { startsAt: new Date(NOW.getTime() + 3_600_000) },
        "d3",
      ),
    ]);

    const { bookings } = await service.day("a", "p", "2026-11-09");

    expect(bookings.map((b) => [b.id, b.reminder])).toEqual([
      ["push-sent", { state: "sent", channel: "push", sentAt }],
      ["manual-sent", { state: "sent", channel: "whatsapp_manual", sentAt }],
      ["push", { state: "push" }],
      ["pending", { state: "pending" }],
      ["late", { state: "pending" }],
      ["push-too-late", { state: "pending" }],
    ]);
  });

  it("fails with NOT_FOUND when the account is missing", async () => {
    const { service, repository } = setup();
    repository.findAccount.mockResolvedValue(null);

    await expect(service.day("a", "p", "2026-11-09")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("booking service: createBlock", () => {
  beforeEach(() => vi.resetAllMocks());

  const range = {
    startsAt: new Date("2026-11-09T13:00:00Z"),
    endsAt: new Date("2026-11-09T14:00:00Z"),
  };

  it("accepts a block for the rest of the day from 08:00 (960 minutes)", async () => {
    const { service, repository } = createTestService();
    repository.insertBooking.mockResolvedValue({ id: "b1" });
    const endsAt = new Date(range.startsAt.getTime() + 960 * 60_000);
    await service.createBlock("a", "p", "u", {
      startsAt: range.startsAt,
      endsAt,
    });
    expect(repository.insertBooking).toHaveBeenCalledWith(
      "a",
      "p",
      expect.objectContaining({ kind: "block", endsAt }),
      expect.any(Date),
    );
  });

  it("returns a Spanish conflict when an exception wins the booking race", async () => {
    const { service, repository } = createTestService();
    repository.insertBooking.mockRejectedValue(new ScheduleConflictError());
    await expect(
      service.createBlock("a", "p", "u", range),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Ese horario ya está ocupado",
    });
  });

  it("inserts a confirmed block with no service, scoped to the caller", async () => {
    const { service, repository } = createTestService();
    repository.insertBooking.mockResolvedValue({ id: "b1" });

    await service.createBlock("a", "p", "user_1", { ...range, note: "Banco" });

    expect(repository.insertBooking).toHaveBeenCalledWith(
      "a",
      "p",
      {
        kind: "block",
        status: "confirmed",
        serviceId: null,
        startsAt: range.startsAt,
        endsAt: range.endsAt,
        note: "Banco",
        createdBy: "user_1",
      },
      NOW,
    );
  });

  it("returns an explicit shape without tokens or deposit data", async () => {
    const { service, repository } = createTestService();
    repository.insertBooking.mockResolvedValue({
      id: "b1",
      kind: "block",
      status: "confirmed",
      startsAt: range.startsAt,
      endsAt: range.endsAt,
      note: "Banco",
      clientName: null,
      clientPhone: null,
      accessToken: "secret",
      depositAmount: 100,
    });

    const result = await service.createBlock("a", "p", "u", range);

    expect(result).toEqual({
      id: "b1",
      kind: "block",
      status: "confirmed",
      startsAt: range.startsAt,
      endsAt: range.endsAt,
      note: "Banco",
      clientName: null,
      clientPhone: null,
      service: null,
    });
  });

  it("answers CONFLICT in Spanish when the slot is taken (23P01)", async () => {
    const { service, repository } = createTestService();
    repository.insertBooking.mockRejectedValue({
      code: "23P01",
      constraint: "booking_no_overlap",
    });

    await expect(
      service.createBlock("a", "p", "user_1", range),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Ese horario ya está ocupado",
    });
  });

  it("rethrows unknown errors untouched", async () => {
    const { service, repository } = createTestService();
    const boom = new Error("db down");
    repository.insertBooking.mockRejectedValue(boom);

    await expect(service.createBlock("a", "p", "u", range)).rejects.toBe(boom);
  });
});

describe("booking service: createAppointment", () => {
  beforeEach(() => vi.resetAllMocks());

  const input = {
    serviceId: "s1",
    startsAt: new Date("2026-11-09T13:00:00Z"),
    clientName: "Juan",
    clientPhone: "5492984123456",
  };

  const setup = () => {
    const t = createTestService();
    t.repository.findAccount.mockResolvedValue(BA);
    t.repository.findService.mockResolvedValue({
      id: "s1",
      durationMin: 45,
      price: 6000,
      isActive: true,
    });
    t.repository.insertBooking.mockResolvedValue({ id: "b1" });
    return t;
  };

  it("derives the end from the duration and snapshots the location and price", async () => {
    const { service, repository } = setup();

    await service.createAppointment("a", "p", "user_1", input);

    expect(repository.findService).toHaveBeenCalledWith("a", "p", "s1");
    expect(repository.insertBooking).toHaveBeenCalledWith(
      "a",
      "p",
      {
        kind: "appointment",
        status: "confirmed",
        serviceId: "s1",
        startsAt: input.startsAt,
        endsAt: new Date("2026-11-09T13:45:00Z"),
        clientName: "Juan",
        clientPhone: "5492984123456",
        locationName: "Barbería Centro",
        locationAddress: "Roca 123",
        price: 6000,
        createdBy: "user_1",
      },
      NOW,
    );
  });

  it("records an arbitrarily old visit as completed without backdating creation or closing the waitlist", async () => {
    const { repository } = setup();
    const waitlist = { onBooked: vi.fn(), onSlotFreed: vi.fn() };
    const service = createBookingService({
      repository,
      now: () => NOW,
      waitlist,
    });
    const startsAt = new Date(NOW.getTime() - 20 * 365 * 86_400_000);
    repository.insertBooking.mockResolvedValue({
      id: "history",
      status: "completed",
      overlapWarning: true,
    });

    const result = await service.createAppointment("a", "p", "user_1", {
      ...input,
      startsAt,
    });

    expect(repository.insertBooking).toHaveBeenCalledWith(
      "a",
      "p",
      expect.objectContaining({
        status: "completed",
        startsAt,
        attendanceMarkedAt: NOW,
        createdBy: "user_1",
      }),
      NOW,
    );
    const data = repository.insertBooking.mock.calls[0]?.[2] as object;
    expect(data).not.toHaveProperty("createdAt");
    expect(data).not.toHaveProperty("accessToken");
    expect(data).not.toHaveProperty("reminderSentAt");
    expect(result).toMatchObject({ status: "completed", overlapWarning: true });
    expect(waitlist.onBooked).not.toHaveBeenCalled();
  });

  it("keeps a walk-in that is still in progress confirmed, not historical", async () => {
    const { service, repository } = setup();
    // Started 10 minutes ago, the 45-minute service ends in the future.
    const startsAt = new Date(NOW.getTime() - 10 * 60_000);

    await service.createAppointment("a", "p", "user_1", { ...input, startsAt });

    const data = repository.insertBooking.mock.calls[0]?.[2] as object;
    expect(data).toMatchObject({ status: "confirmed" });
    expect(data).not.toHaveProperty("attendanceMarkedAt");
  });

  it.each([
    ["ended while a future draft was open", 45, false],
    ["is still in progress but was shown as finished", 10, true],
  ])("refuses to save when the visit %s", async (_, minutesAgo, historical) => {
    const { service, repository } = setup();
    const startsAt = new Date(NOW.getTime() - minutesAgo * 60_000);

    await expect(
      service.createAppointment("a", "p", "user_1", {
        ...input,
        startsAt,
        historical,
      }),
    ).rejects.toMatchObject({ code: "UNPROCESSABLE_CONTENT" });
    expect(repository.insertBooking).not.toHaveBeenCalled();

    await service.createAppointment("a", "p", "user_1", {
      ...input,
      startsAt,
      historical: !historical,
    });
    expect(repository.insertBooking).toHaveBeenCalledOnce();
  });

  it("treats a visit that ended exactly now as historical", async () => {
    const { service, repository } = setup();
    const startsAt = new Date(NOW.getTime() - 45 * 60_000);

    await service.createAppointment("a", "p", "user_1", { ...input, startsAt });

    expect(repository.insertBooking.mock.calls[0]?.[2]).toMatchObject({
      status: "completed",
      attendanceMarkedAt: NOW,
    });
  });

  it.each([4, 721])(
    "rejects a persisted service duration of %i minutes in the backend",
    async (durationMin) => {
      const { service, repository } = setup();
      repository.findService.mockResolvedValue({
        id: "s1",
        durationMin,
        isActive: true,
      });
      await expect(
        service.createAppointment("a", "p", "u", input),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(repository.insertBooking).not.toHaveBeenCalled();
    },
  );

  it.each([5, 720])(
    "accepts a service duration of %i minutes",
    async (durationMin) => {
      const { service, repository } = setup();
      repository.findService.mockResolvedValue({
        id: "s1",
        durationMin,
        isActive: true,
      });
      await service.createAppointment("a", "p", "u", input);
      expect(repository.insertBooking).toHaveBeenCalledWith(
        "a",
        "p",
        expect.objectContaining({
          endsAt: new Date(input.startsAt.getTime() + durationMin * 60_000),
        }),
        NOW,
      );
    },
  );

  it("returns an explicit shape without tokens or deposit data", async () => {
    const { service, repository } = setup();
    repository.insertBooking.mockResolvedValue({
      id: "b1",
      kind: "appointment",
      status: "confirmed",
      startsAt: input.startsAt,
      endsAt: new Date("2026-11-09T13:45:00Z"),
      note: null,
      clientName: "Juan",
      clientPhone: "5492984123456",
      accessToken: "secret",
      depositAmount: 100,
    });
    repository.findService.mockResolvedValue({
      id: "s1",
      name: "Corte",
      durationMin: 45,
      isActive: true,
      price: 8000,
    });

    const result = await service.createAppointment("a", "p", "u", input);

    expect(result).not.toHaveProperty("accessToken");
    expect(result).not.toHaveProperty("depositAmount");
    expect(result.service).toEqual({
      id: "s1",
      name: "Corte",
      durationMin: 45,
    });
  });

  it("rejects a service that is not the barber's (NOT_FOUND)", async () => {
    const { service, repository } = setup();
    repository.findService.mockResolvedValue(null);

    await expect(
      service.createAppointment("a", "p", "u", input),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(repository.insertBooking).not.toHaveBeenCalled();
  });

  it("rejects an inactive service", async () => {
    const { service, repository } = setup();
    repository.findService.mockResolvedValue({
      id: "s1",
      durationMin: 30,
      isActive: false,
    });

    await expect(
      service.createAppointment("a", "p", "u", input),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Ese servicio está desactivado",
    });
    expect(repository.insertBooking).not.toHaveBeenCalled();
  });

  it("answers CONFLICT when the slot is taken", async () => {
    const { service, repository } = setup();
    repository.insertBooking.mockRejectedValue({ code: "23P01" });

    await expect(
      service.createAppointment("a", "p", "u", input),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });
});

describe("booking service: cancel", () => {
  beforeEach(() => vi.resetAllMocks());

  it("cancels an active booking as the professional", async () => {
    const { service, repository } = createTestService();
    repository.findBooking.mockResolvedValue({ id: "b1", status: "confirmed" });
    repository.markCancelled.mockResolvedValue({
      id: "b1",
      status: "cancelled",
      cancellationReason: null,
    });

    const result = await service.cancel("a", "p", "b1");

    expect(repository.findBooking).toHaveBeenCalledWith("a", "p", "b1");
    expect(repository.markCancelled).toHaveBeenCalledWith(
      "a",
      "p",
      "b1",
      NOW,
      null,
    );
    expect(result).toEqual({
      id: "b1",
      status: "cancelled",
      noticeSent: false,
      reason: null,
    });
  });

  it("returns an explicit shape without tokens or deposit data", async () => {
    const { service, repository } = createTestService();
    const leaky = {
      id: "b1",
      accessToken: "secret",
      depositAmount: 100,
      depositProofPublicId: "proof",
    };
    repository.findBooking.mockResolvedValueOnce({
      ...leaky,
      status: "cancelled",
    });
    repository.findBooking.mockResolvedValueOnce({
      ...leaky,
      status: "confirmed",
    });
    repository.markCancelled.mockResolvedValue({
      ...leaky,
      status: "cancelled",
    });

    for (const result of [
      await service.cancel("a", "p", "b1"),
      await service.cancel("a", "p", "b1"),
    ])
      expect(Object.keys(result).sort()).toEqual([
        "id",
        "noticeSent",
        "reason",
        "status",
      ]);
  });

  it.each([NOW, null])(
    "returns the persisted cancellation after losing the update race (claim: %s)",
    async (claim) => {
      const send = vi.fn();
      const { service, repository } = createTestService({
        whatsappCancellation: { send },
      });
      repository.findBooking
        .mockResolvedValueOnce({ id: "b1", status: "confirmed" })
        .mockResolvedValueOnce({
          id: "b1",
          status: "cancelled",
          cancellationNoticeSentAt: claim,
          cancellationReason: "Original reason",
        });
      repository.markCancelled.mockResolvedValue(null);

      expect(await service.cancel("a", "p", "b1", "Retry reason")).toEqual({
        id: "b1",
        status: "cancelled",
        noticeSent: claim !== null,
        reason: "Original reason",
      });
      expect(send).not.toHaveBeenCalled();
    },
  );

  it("re-reads when the guarded update loses a race: completed is refused", async () => {
    const { service, repository } = createTestService();
    repository.findBooking
      .mockResolvedValueOnce({ id: "b1", status: "confirmed" })
      .mockResolvedValueOnce({ id: "b1", status: "completed" });
    repository.markCancelled.mockResolvedValue(null);

    await expect(service.cancel("a", "p", "b1")).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Este turno ya no se puede cancelar",
    });
  });

  it("re-reads when the guarded update loses a race: a vanished row is not found", async () => {
    const { service, repository } = createTestService();
    repository.findBooking
      .mockResolvedValueOnce({ id: "b1", status: "confirmed" })
      .mockResolvedValueOnce(undefined);
    repository.markCancelled.mockResolvedValue(null);

    await expect(service.cancel("a", "p", "b1")).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Turno no encontrado",
    });
  });

  it.each([NOW, null])(
    "returns the persisted cancellation on retry without sending (claim: %s)",
    async (claim) => {
      const send = vi.fn();
      const { service, repository } = createTestService({
        whatsappCancellation: { send },
      });
      repository.findBooking.mockResolvedValue({
        id: "b1",
        status: "cancelled",
        cancellationNoticeSentAt: claim,
        cancellationReason: "Original reason",
      });

      const result = await service.cancel("a", "p", "b1", "Retry reason");

      expect(repository.markCancelled).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
      expect(result).toEqual({
        id: "b1",
        status: "cancelled",
        noticeSent: claim !== null,
        reason: "Original reason",
      });
    },
  );

  it("explains why an elapsed deposit hold is no longer cancellable", async () => {
    const { service, repository } = createTestService();
    repository.findBooking.mockResolvedValue({
      status: "pending_deposit",
      holdExpiresAt: NOW,
      depositProofUploadedAt: null,
    });
    await expect(service.cancel("a", "p", "b1")).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "La reserva venció y ya no se puede cancelar.",
    });
    expect(repository.markCancelled).not.toHaveBeenCalled();
  });

  it("refuses to cancel a completed or no-show booking", async () => {
    const { service, repository } = createTestService();
    for (const status of ["completed", "no_show"]) {
      repository.findBooking.mockResolvedValue({ id: "b1", status });
      await expect(service.cancel("a", "p", "b1")).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Este turno ya no se puede cancelar",
      });
    }
    expect(repository.markCancelled).not.toHaveBeenCalled();
  });

  it("NOT_FOUND when it is not the caller's", async () => {
    const { service, repository } = createTestService();
    repository.findBooking.mockResolvedValue(null);

    await expect(service.cancel("a", "p", "b1")).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Turno no encontrado",
    });
  });
});

describe("booking service: cancellation notice", () => {
  const booking = {
    id: "b1",
    kind: "appointment",
    status: "confirmed",
    createdBy: null,
    accessToken: "private-booking-token",
    startsAt: new Date("2026-11-06T01:15:00Z"),
    clientPhone: "5491112345678",
  };
  const profile = {
    ...BA,
    name: "  Estudio\t Centro  ",
    slug: "estudio-centro",
    accessStatus: "active",
    accessUntil: new Date("2026-12-05T12:00:00Z"),
    plan: "basico",
  };

  const setup = (
    row: Record<string, unknown> = {},
    account: Record<string, unknown> = {},
    whatsappBudget = vi.fn().mockResolvedValue(true),
  ) => {
    const send = vi.fn().mockResolvedValue(true);
    const log = vi.fn();
    const isDemoUser = vi.fn().mockReturnValue(false);
    const { service, repository } = createTestService({
      whatsappCancellation: { send },
      isDemoUser,
      whatsappBudget,
      log,
    });
    repository.findBooking.mockResolvedValue({ ...booking, ...row });
    repository.markCancelled.mockImplementation(
      (
        _accountId,
        _professionalId,
        _id,
        _at,
        cancellationReason: string | null,
      ) =>
        Promise.resolve({
          ...booking,
          ...row,
          status: "cancelled",
          cancelledBy: "professional",
          cancellationReason,
        }),
    );
    repository.findCancellationNoticeProfile.mockResolvedValue({
      ...profile,
      ...account,
    });
    repository.claimCancellationNotice.mockResolvedValue(true);
    return { service, repository, send, isDemoUser, log };
  };

  it("stores the cleaned reason and sends only after the cancellation and claim", async () => {
    const { service, repository, send } = setup();

    await expect(
      service.cancel("a", "p", "b1", "  Cambio\n de\t horario ", "user_1"),
    ).resolves.toEqual({
      id: "b1",
      status: "cancelled",
      noticeSent: true,
      reason: "Cambio de horario",
    });
    expect(repository.markCancelled).toHaveBeenCalledWith(
      "a",
      "p",
      "b1",
      NOW,
      "Cambio de horario",
    );
    expect(repository.claimCancellationNotice).toHaveBeenCalledWith(
      "a",
      "p",
      "b1",
      NOW,
    );
    expect(repository.markCancelled).toHaveBeenCalledBefore(
      repository.claimCancellationNotice,
    );
    expect(repository.claimCancellationNotice).toHaveBeenCalledBefore(send);
    expect(send).toHaveBeenCalledExactlyOnceWith(
      "5491112345678",
      {
        name: "Estudio Centro",
        date: "05/11/2026",
        time: "22:15",
        reason: "Cambio de horario",
        slug: "estudio-centro",
      },
      { accountId: "a", bookingId: "b1" },
    );
  });

  it.each([
    ["manual booking even with a token", { createdBy: "professional" }],
    ["booking without a token", { accessToken: null }],
    ["booking without a phone", { clientPhone: null }],
    ["past appointment", { startsAt: new Date(NOW.getTime() - 1) }],
    ["appointment starting now", { startsAt: NOW }],
    ["block", { kind: "block" }],
  ] as const)("does not claim or send for a %s", async (_, row) => {
    const { service, repository, send } = setup(row);
    await expect(service.cancel("a", "p", "b1")).resolves.toMatchObject({
      noticeSent: false,
    });
    expect(repository.claimCancellationNotice).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("does not notify a booking that the client already cancelled", async () => {
    const { service, repository, send } = setup({
      status: "cancelled",
      cancelledBy: "client",
    });
    await expect(service.cancel("a", "p", "b1")).resolves.toMatchObject({
      noticeSent: false,
    });
    expect(repository.markCancelled).not.toHaveBeenCalled();
    expect(repository.claimCancellationNotice).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("still cancels for suspended accounts and demo users, without sending", async () => {
    const expired = setup({}, { accessStatus: "suspended" });
    const demo = setup();
    demo.isDemoUser.mockReturnValue(true);
    for (const { service, repository, send } of [expired, demo]) {
      await expect(
        service.cancel("a", "p", "b1", undefined, "user_1"),
      ).resolves.toMatchObject({ status: "cancelled", noticeSent: false });
      expect(repository.claimCancellationNotice).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
    }
    expect(demo.isDemoUser).toHaveBeenCalledWith("user_1");
  });

  it("still cancels but sends no notice once the plan's WhatsApp messages run out", async () => {
    const whatsappBudget = vi.fn().mockResolvedValue(false);
    const { service, repository, send } = setup({}, {}, whatsappBudget);
    await expect(service.cancel("a", "p", "b1")).resolves.toMatchObject({
      status: "cancelled",
      noticeSent: false,
    });
    expect(whatsappBudget).toHaveBeenCalledWith("a", "basico", NOW);
    expect(repository.claimCancellationNotice).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it("sends once when two calls try to claim the notice", async () => {
    const { service, repository, send } = setup();
    repository.claimCancellationNotice
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);
    const results = await Promise.all([
      service.cancel("a", "p", "b1", "  "),
      service.cancel("a", "p", "b1"),
    ]);
    expect(results.map(({ noticeSent }) => noticeSent)).toEqual([true, false]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[1]).toMatchObject({ reason: "No informado" });
    expect(repository.markCancelled.mock.calls[0]?.[4]).toBeNull();
  });

  it.each([
    ["a definite Meta refusal", new Error("HTTP 400 (Meta code 132001)"), true],
    [
      "an unconfirmed send",
      new UnconfirmedSendError("WhatsApp reminder", "TimeoutError"),
      false,
    ],
  ] as const)(
    "keeps cancellation successful after %s",
    async (_, error, release) => {
      const { service, repository, send, log } = setup();
      send.mockRejectedValue(error);
      await expect(service.cancel("a", "p", "b1")).resolves.toEqual({
        id: "b1",
        status: "cancelled",
        noticeSent: false,
        reason: null,
      });
      expect(log).toHaveBeenCalled();
      if (release) {
        expect(repository.releaseCancellationNotice).toHaveBeenCalledWith(
          "a",
          "p",
          "b1",
          NOW,
        );
      } else {
        expect(repository.releaseCancellationNotice).not.toHaveBeenCalled();
      }
    },
  );

  it.each([
    { status: 504, outcome: "unconfirmed", release: false },
    { status: 400, outcome: "failed", release: true },
  ])(
    "records one $outcome cancellation on HTTP $status and handles the claim",
    async ({ status, outcome, release }) => {
      const fetch = vi
        .fn<typeof globalThis.fetch>()
        .mockResolvedValue(new Response(null, { status }));
      const record = vi.fn().mockResolvedValue(undefined);
      const { service, repository, send } = setup();
      const sender = createWhatsAppCancellationSender({
        production: true,
        phoneNumberId: "123",
        accessToken: "secret",
        fetch,
        record,
      });
      send.mockImplementation(sender.send.bind(sender));

      await expect(service.cancel("a", "p", "b1")).resolves.toMatchObject({
        status: "cancelled",
      });
      expect(repository.claimCancellationNotice).toHaveBeenCalledTimes(1);
      expect(record).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ accountId: "a", bookingId: "b1", outcome }),
      );
      expect(repository.releaseCancellationNotice).toHaveBeenCalledTimes(
        release ? 1 : 0,
      );
    },
  );
});

describe("booking service: markAttendance", () => {
  beforeEach(() => vi.resetAllMocks());

  const started = {
    id: "b1",
    kind: "appointment",
    status: "confirmed",
    startsAt: new Date("2026-11-05T11:00:00Z"),
  };

  it("marks a started booking as no-show while its receipt still awaits validation", async () => {
    const { service, repository } = createTestService();
    repository.findBooking.mockResolvedValue({
      ...started,
      status: "pending_deposit",
      depositProofUploadedAt: NOW,
      holdExpiresAt: null,
    });
    repository.markAttendance.mockResolvedValue({
      id: "b1",
      status: "no_show",
      attendanceMarkedAt: NOW,
    });
    await expect(
      service.markAttendance("a", "p", "b1", "no_show"),
    ).resolves.toMatchObject({ status: "no_show" });
    await expect(
      service.markAttendance("a", "p", "b1", "completed"),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(repository.markAttendance).toHaveBeenCalledOnce();
  });

  it("marks a started appointment and returns its new state", async () => {
    const { service, repository } = createTestService();
    repository.findBooking.mockResolvedValue(started);
    repository.markAttendance.mockResolvedValue({
      id: "b1",
      status: "no_show",
      attendanceMarkedAt: NOW,
    });

    const result = await service.markAttendance("a", "p", "b1", "no_show");

    expect(repository.markAttendance).toHaveBeenCalledWith(
      "a",
      "p",
      "b1",
      "no_show",
      NOW,
    );
    expect(result).toEqual({
      id: "b1",
      status: "no_show",
      attendanceMarkedAt: NOW,
    });
  });

  it("lets the barber correct an already marked appointment", async () => {
    const { service, repository } = createTestService();
    repository.findBooking.mockResolvedValue({ ...started, status: "no_show" });
    repository.markAttendance.mockResolvedValue({
      id: "b1",
      status: "completed",
      attendanceMarkedAt: NOW,
    });

    const result = await service.markAttendance("a", "p", "b1", "completed");

    expect(result.status).toBe("completed");
  });

  it("refuses an appointment that has not started yet", async () => {
    const { service, repository } = createTestService();
    repository.findBooking.mockResolvedValue({
      ...started,
      startsAt: new Date("2026-11-05T12:30:00Z"),
    });

    await expect(
      service.markAttendance("a", "p", "b1", "completed"),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "El turno todavía no empezó",
    });
    expect(repository.markAttendance).not.toHaveBeenCalled();
  });

  it("refuses cancelled bookings, expired bookings, pending deposits and blocks", async () => {
    const { service, repository } = createTestService();
    for (const over of [
      { status: "cancelled" },
      { status: "expired" },
      { status: "pending_deposit" },
      { kind: "block" },
    ]) {
      repository.findBooking.mockResolvedValueOnce({ ...started, ...over });
      await expect(
        service.markAttendance("a", "p", "b1", "completed"),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "La asistencia de este turno no se puede marcar",
      });
    }
    expect(repository.markAttendance).not.toHaveBeenCalled();
  });

  it("is not found for another barber's booking", async () => {
    const { service, repository } = createTestService();
    repository.findBooking.mockResolvedValue(null);

    await expect(
      service.markAttendance("a", "p", "b1", "completed"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("refuses when the guarded update loses a race", async () => {
    const { service, repository } = createTestService();
    repository.findBooking.mockResolvedValue(started);
    repository.markAttendance.mockResolvedValue(null);

    await expect(
      service.markAttendance("a", "p", "b1", "completed"),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe("booking service: incomeSummary", () => {
  beforeEach(() => vi.resetAllMocks());

  const row = (status: string, price: number | null) => ({
    status,
    startsAt: new Date("2026-11-04T15:00:00Z"),
    createdAt: new Date("2026-11-01T15:00:00Z"),
    price,
  });

  it("sums the range like the day summary, in the account zone", async () => {
    const { service, repository } = createTestService();
    repository.findAccount.mockResolvedValue(BA);
    repository.listAttendance.mockResolvedValue([
      row("completed", 8000),
      row("completed", 5000),
      row("confirmed", 6000),
      row("no_show", 7000),
      row("confirmed", null),
    ]);

    const summary = await service.incomeSummary(
      "a",
      "p",
      "2026-11-01",
      "2026-12-01",
    );

    expect(repository.listAttendance).toHaveBeenCalledWith(
      "a",
      "p",
      new Date("2026-11-01T03:00:00Z"),
      new Date("2026-12-01T03:00:00Z"),
    );
    expect(summary).toEqual({ clients: 4, expected: 19000, collected: 13000 });
  });

  it("fails with NOT_FOUND when the account is missing", async () => {
    const { service, repository } = createTestService();
    repository.findAccount.mockResolvedValue(undefined);
    await expect(
      service.incomeSummary("a", "p", "2026-11-01", "2026-12-01"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("booking service: attendanceStats", () => {
  beforeEach(() => vi.resetAllMocks());

  const HOUR = 60 * 60 * 1000;
  const row = (status: string, leadHours: number, price: number | null) => {
    const startsAt = new Date("2026-11-04T15:00:00Z");
    return {
      status,
      startsAt,
      createdAt: new Date(startsAt.getTime() - leadHours * HOUR),
      price,
    };
  };

  it("reads the local-day window of the account zone", async () => {
    const { service, repository } = createTestService();
    repository.findAccount.mockResolvedValue(BA);
    repository.listAttendance.mockResolvedValue([]);

    await service.attendanceStats("a", "p", "2026-11-01", "2026-12-01");

    expect(repository.listAttendance).toHaveBeenCalledWith(
      "a",
      "p",
      new Date("2026-11-01T03:00:00Z"),
      new Date("2026-12-01T03:00:00Z"),
    );
  });

  it("splits by the 48 h lead, counts lost money and unmarked ones", async () => {
    const { service, repository } = createTestService();
    repository.findAccount.mockResolvedValue(BA);
    repository.listAttendance.mockResolvedValue([
      row("no_show", 2, 8000),
      row("completed", 47.9, 8000),
      row("no_show", 48, 10000),
      row("completed", 72, 10000),
      row("completed", 100, 10000),
      row("confirmed", 5, 8000),
      {
        ...row("confirmed", 5, 8000),
        startsAt: new Date("2026-11-06T15:00:00Z"),
      },
    ]);

    const stats = await service.attendanceStats(
      "a",
      "p",
      "2026-11-01",
      "2026-12-01",
    );

    expect(stats).toEqual({
      leadHours: 48,
      noShow: 2,
      lostAmount: 18000,
      unmarked: 1,
      underLead: { total: 2, noShow: 1, rate: 0.5 },
      overLead: { total: 3, noShow: 1, rate: 1 / 3 },
    });
  });

  it("has no rate for an empty bucket", async () => {
    const { service, repository } = createTestService();
    repository.findAccount.mockResolvedValue(BA);
    repository.listAttendance.mockResolvedValue([]);

    const stats = await service.attendanceStats(
      "a",
      "p",
      "2026-11-01",
      "2026-12-01",
    );

    expect(stats.underLead).toEqual({ total: 0, noShow: 0, rate: null });
    expect(stats.lostAmount).toBe(0);
  });
});

describe("booking service: reminderList", () => {
  beforeEach(() => vi.resetAllMocks());

  const candidate = (
    id: string,
    leadHours: number,
    over: { startsAt?: Date; hasPush?: boolean } = {},
  ) => {
    const startsAt = over.startsAt ?? new Date("2026-11-06T13:00:00Z");
    return {
      id,
      startsAt,
      createdAt: new Date(startsAt.getTime() - leadHours * 3_600_000),
      clientName: "Ana",
      clientPhone: "5492984123456",
      serviceName: "Corte",
      professionalName: "Juan",
      hasPush: over.hasPush ?? false,
    };
  };

  it("lists what is left of today and tomorrow in the account zone, however late each appointment was booked", async () => {
    const { service, repository } = createTestService();
    repository.findAccount.mockResolvedValue(BA);
    // NOW is 2026-11-05 09:00 in Buenos Aires.
    const inAnHour = new Date(NOW.getTime() + 3_600_000);
    repository.listReminderCandidates.mockResolvedValue([
      candidate("today", 2, { startsAt: inAnHour }),
      // Push, but no hourly run is left before it: the barber reminds.
      candidate("today-push", 2, { startsAt: inAnHour, hasPush: true }),
      candidate("exactly-48", 48),
      candidate("short", 47.9),
      candidate("long", 200),
      // Push goes out from today's 10:00 run on: not the barber's.
      candidate("tomorrow-push", 30, { hasPush: true }),
    ]);

    const result = await service.reminderList("acc", "pro");

    // From now to the end of tomorrow (the 6th), local.
    expect(repository.listReminderCandidates).toHaveBeenCalledWith(
      "acc",
      "pro",
      NOW,
      new Date("2026-11-07T03:00:00Z"),
      NOW,
    );
    expect(result.timezone).toBe(BA.timezone);
    expect(result.reminders.map((r) => r.id)).toEqual([
      "today",
      "today-push",
      "exactly-48",
      "short",
      "long",
    ]);
    expect(result.reminders[0]).not.toHaveProperty("createdAt");
    expect(result.reminders[0]).not.toHaveProperty("hasPush");
    expect(result.reminders[0]).toMatchObject({
      clientName: "Ana",
      clientPhone: "5492984123456",
      serviceName: "Corte",
      professionalName: "Juan",
    });
  });

  it("fails with NOT_FOUND when the account is missing", async () => {
    const { service, repository } = createTestService();
    repository.findAccount.mockResolvedValue(null);

    await expect(service.reminderList("acc", "pro")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("booking service: markReminderSent", () => {
  beforeEach(() => vi.resetAllMocks());

  it("claims the reminder as sent by WhatsApp now", async () => {
    const { service, repository } = createTestService();
    const claimed = {
      id: "b1",
      reminderSentAt: NOW,
      reminderChannel: "whatsapp_manual",
    };
    repository.markReminderSent.mockResolvedValue(claimed);

    expect(await service.markReminderSent("acc", "pro", "b1")).toEqual(claimed);
    expect(repository.markReminderSent).toHaveBeenCalledWith(
      "acc",
      "pro",
      "b1",
      NOW,
    );
    expect(repository.findBooking).not.toHaveBeenCalled();
  });

  it("keeps the first reminder when it was already sent (a repeat tap, or push)", async () => {
    const { service, repository } = createTestService();
    const sentAt = new Date("2026-11-04T13:00:00Z");
    repository.markReminderSent.mockResolvedValue(null);
    repository.findBooking.mockResolvedValue({
      id: "b1",
      kind: "appointment",
      reminderSentAt: sentAt,
      reminderChannel: "push",
    });

    expect(await service.markReminderSent("acc", "pro", "b1")).toEqual({
      id: "b1",
      reminderSentAt: sentAt,
      reminderChannel: "push",
    });
  });

  it("claims over a push device when no hourly run is left to push it", async () => {
    const { service, repository } = createTestService();
    const claimed = {
      id: "b1",
      reminderSentAt: NOW,
      reminderChannel: "whatsapp_manual",
    };
    repository.markReminderSent
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(claimed);
    repository.findBooking.mockResolvedValue({
      id: "b1",
      kind: "appointment",
      startsAt: new Date(NOW.getTime() + 3_600_000),
      reminderSentAt: null,
      reminderChannel: null,
    });
    repository.findAccount.mockResolvedValue(BA);

    expect(await service.markReminderSent("acc", "pro", "b1")).toEqual(claimed);
    expect(repository.markReminderSent).toHaveBeenLastCalledWith(
      "acc",
      "pro",
      "b1",
      NOW,
      true,
    );
  });

  it("leaves a push device alone while an hourly run is still due", async () => {
    const { service, repository } = createTestService();
    repository.markReminderSent.mockResolvedValue(null);
    repository.findBooking.mockResolvedValue({
      id: "b1",
      kind: "appointment",
      startsAt: new Date("2026-11-07T13:00:00Z"),
      reminderSentAt: null,
      reminderChannel: null,
    });
    repository.findAccount.mockResolvedValue(BA);

    expect(await service.markReminderSent("acc", "pro", "b1")).toEqual({
      id: "b1",
      reminderSentAt: null,
      reminderChannel: null,
    });
    expect(repository.markReminderSent).toHaveBeenCalledTimes(1);
  });

  it("answers NOT_FOUND for another barber's booking or a block", async () => {
    const { service, repository } = createTestService();
    repository.markReminderSent.mockResolvedValue(null);
    repository.findBooking
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "b2", kind: "block" });

    for (const id of ["b1", "b2"])
      await expect(
        service.markReminderSent("acc", "pro", id),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("booking service: clients", () => {
  beforeEach(() => vi.resetAllMocks());

  it("lists the barber's clients with the account zone", async () => {
    const { service, repository } = createTestService();
    repository.findAccount.mockResolvedValue(BA);
    const rows = [
      {
        key: "2984123456",
        name: "Ana",
        phone: "2984 123456",
        bookings: 3,
        lastStartsAt: NOW,
      },
    ];
    repository.listClients.mockResolvedValue(rows);

    await expect(service.clients("acc_1", "pro_1")).resolves.toEqual({
      timezone: BA.timezone,
      clients: rows,
    });
    expect(repository.listClients).toHaveBeenCalledWith("acc_1", "pro_1");
  });

  it("masks visitor phones but preserves seeded demo phones", async () => {
    vi.stubEnv("DEMO_CLERK_USER_ID", "user_demo");
    try {
      const { service, repository } = createTestService();
      repository.findAccount.mockResolvedValue(BA);
      const seededPhone = [...DEMO_SEED_PHONES][0] ?? "";
      repository.listClients.mockResolvedValue([
        {
          name: "Seed client",
          key: seededPhone,
          phone: seededPhone,
          bookings: 2,
          lastStartsAt: NOW,
        },
        {
          name: "Visitor client",
          key: "5492984123456",
          recordId: "visitor-booking-id",
          phone: "5492984123456",
          bookings: 1,
          lastStartsAt: NOW,
        },
      ]);

      await expect(
        service.clients("acc", "pro", "user_demo"),
      ).resolves.toMatchObject({
        clients: [
          { name: "Seed client", phone: seededPhone },
          { name: "Visitor client", phone: "549298412••••" },
        ],
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("leaves phones unchanged for a non-demo account", async () => {
    const { service, repository } = createTestService();
    repository.findAccount.mockResolvedValue(BA);
    repository.listClients.mockResolvedValue([
      {
        name: "Visitor client",
        key: "5492984123456",
        phone: "5492984123456",
        bookings: 1,
        lastStartsAt: NOW,
      },
    ]);
    await expect(
      service.clients("acc", "pro", "user_regular"),
    ).resolves.toMatchObject({
      clients: [{ phone: "5492984123456" }],
    });
  });

  it("refuses an account that does not exist", async () => {
    const { service, repository } = createTestService();
    repository.findAccount.mockResolvedValue(null);

    await expect(service.clients("acc_1", "pro_1")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(repository.listClients).not.toHaveBeenCalled();
  });
});

describe("booking service: waitlist hooks", () => {
  beforeEach(() => vi.resetAllMocks());

  const setup = () => {
    const t = createTestService();
    const waitlist = {
      onSlotFreed: vi.fn().mockResolvedValue(undefined),
      onBooked: vi.fn().mockResolvedValue(undefined),
    };
    const service = createBookingService({
      repository: t.repository,
      now: () => NOW,
      waitlist,
    });
    return { ...t, service, waitlist };
  };

  it("offers a cancelled appointment's slot to the waitlist, never a block's", async () => {
    const { service, repository, waitlist } = setup();
    const startsAt = new Date("2026-11-10T13:00:00Z");
    repository.findBooking.mockResolvedValue({
      id: "b1",
      kind: "appointment",
      status: "confirmed",
      startsAt,
    });
    repository.markCancelled.mockResolvedValue({
      id: "b1",
      status: "cancelled",
    });

    await service.cancel("a", "p", "b1");
    expect(waitlist.onSlotFreed).toHaveBeenCalledWith({
      accountId: "a",
      professionalId: "p",
      startsAt,
    });

    waitlist.onSlotFreed.mockClear();
    repository.findBooking.mockResolvedValue({
      id: "b2",
      kind: "block",
      status: "confirmed",
      startsAt,
    });
    repository.markCancelled.mockResolvedValue({
      id: "b2",
      status: "cancelled",
    });
    await service.cancel("a", "p", "b2");
    expect(waitlist.onSlotFreed).not.toHaveBeenCalled();
  });

  it("closes the waitlist entry of the number the barber typed, normalized", async () => {
    const { service, repository, waitlist } = setup();
    repository.findAccount.mockResolvedValue(BA);
    repository.findService.mockResolvedValue({
      id: "s1",
      durationMin: 30,
      isActive: true,
    });
    repository.insertBooking.mockResolvedValue({ id: "b1" });
    const input = {
      serviceId: "s1",
      startsAt: new Date("2026-11-10T13:00:00Z"),
      clientName: "Ana",
    };

    await service.createAppointment("a", "p", "u", {
      ...input,
      clientPhone: "2984 12-3456",
    });
    expect(waitlist.onBooked).toHaveBeenCalledWith("p", "5492984123456");

    await service.createAppointment("a", "p", "u", input);
    expect(waitlist.onBooked).toHaveBeenLastCalledWith("p", null);
  });
});
