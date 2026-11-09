import { beforeEach, describe, expect, it, vi } from "vitest";

import { createBookingService } from "../booking.service";

const NOW = new Date("2026-11-05T12:00:00Z");
const BA = {
  timezone: "America/Argentina/Buenos_Aires",
  locationName: "Barbería Centro",
  locationAddress: "Roca 123",
};
const iso = (d: Date) => d.toISOString();

const createTestService = () => {
  const repository = {
    findAccount: vi.fn(),
    listWeekly: vi.fn(),
    listExceptions: vi.fn(),
    listBookings: vi.fn(),
    findService: vi.fn(),
    insertBooking: vi.fn(),
    findBooking: vi.fn(),
    markCancelled: vi.fn(),
  };
  const service = createBookingService({ repository, now: () => NOW });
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
        },
        service: { id: "s1", name: "Corte", durationMin: 30 },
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
        reminder: "none",
      },
      expect.objectContaining({ id: "b2", kind: "block", service: null }),
    ]);
    expect(bookings[0]).not.toHaveProperty("accessToken");
  });

  it("tells whether the client asked for the push reminder and whether it went out", async () => {
    const { service, repository } = setup();
    const row = (id: string, reminder: unknown) => ({
      booking: {
        id,
        kind: "appointment",
        status: "confirmed",
        startsAt: new Date("2026-11-09T13:00:00Z"),
        endsAt: new Date("2026-11-09T13:30:00Z"),
        note: null,
        clientName: "Juan",
        clientPhone: "5492984123456",
      },
      service: null,
      reminder,
    });
    repository.listBookings.mockResolvedValue([
      row("none", null),
      row("on", { sentAt: null }),
      row("sent", { sentAt: new Date("2026-11-08T23:00:00Z") }),
    ]);

    const { bookings } = await service.day("a", "p", "2026-11-09");

    expect(bookings.map((b) => [b.id, b.reminder])).toEqual([
      ["none", "none"],
      ["on", "on"],
      ["sent", "sent"],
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
      isActive: true,
    });
    t.repository.insertBooking.mockResolvedValue({ id: "b1" });
    return t;
  };

  it("derives the end from the duration and snapshots the location", async () => {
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
        createdBy: "user_1",
      },
      NOW,
    );
  });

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
    });

    const result = await service.cancel("a", "p", "b1");

    expect(repository.findBooking).toHaveBeenCalledWith("a", "p", "b1");
    expect(repository.markCancelled).toHaveBeenCalledWith("a", "p", "b1", NOW);
    expect(result).toEqual({ id: "b1", status: "cancelled" });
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
      expect(Object.keys(result).sort()).toEqual(["id", "status"]);
  });

  it("re-reads when the guarded update loses a race: cancelled is a no-op", async () => {
    const { service, repository } = createTestService();
    repository.findBooking
      .mockResolvedValueOnce({ id: "b1", status: "confirmed" })
      .mockResolvedValueOnce({ id: "b1", status: "cancelled" });
    repository.markCancelled.mockResolvedValue(null);

    expect(await service.cancel("a", "p", "b1")).toEqual({
      id: "b1",
      status: "cancelled",
    });
  });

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

  it("is a no-op for a booking that is already cancelled", async () => {
    const { service, repository } = createTestService();
    repository.findBooking.mockResolvedValue({ id: "b1", status: "cancelled" });

    const result = await service.cancel("a", "p", "b1");

    expect(repository.markCancelled).not.toHaveBeenCalled();
    expect(result).toEqual({ id: "b1", status: "cancelled" });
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
