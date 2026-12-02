import { beforeEach, describe, expect, it, vi } from "vitest";

import { createClientsService } from "../../clients/clients.service";
import { createBookingService } from "../booking.service";

const NOW = new Date("2026-11-05T13:00:00Z");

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
    findCancellationNoticeProfile: vi.fn(),
    claimCancellationNotice: vi.fn(),
    releaseCancellationNotice: vi.fn(),
    markAttendance: vi.fn(),
    listAttendance: vi.fn(),
    listReminderCandidates: vi.fn(),
    markReminderSent: vi.fn(),
    listClients: vi.fn(),
    listClientVisits: vi.fn(),
  };
  repository.findAccount.mockResolvedValue({
    timezone: "America/Argentina/Buenos_Aires",
  });
  repository.listClients.mockResolvedValue([
    {
      key: "5492984123456",
      recordId: "opaque-booking-id",
      name: "Ana",
      phone: "5492984123456",
      bookings: 1,
      lastStartsAt: new Date("2026-11-01T13:00:00Z"),
    },
  ]);
  repository.listClientVisits.mockResolvedValue([
    {
      id: "b",
      startsAt: new Date("2026-11-01T13:00:00Z"),
      serviceName: "Corte",
      status: "completed",
      price: 5000,
    },
  ]);
  return {
    repository,
    service: createBookingService({ repository, now: () => NOW }),
  };
};

describe("booking client record source", () => {
  beforeEach(() => vi.resetAllMocks());

  it("reads only the requested client's appointments in context scope", async () => {
    const { service, repository } = createTestService();
    expect(
      await service.findClientRecord("a", "p", "5492984123456", "user"),
    ).toMatchObject({
      clientKey: "5492984123456",
      name: "Ana",
      phone: "5492984123456",
      visits: [{ price: 5000 }],
    });
    expect(repository.listClientVisits).toHaveBeenCalledWith(
      "a",
      "p",
      "5492984123456",
    );
    expect(
      await service.findClientRecord("a", "p", "foreign", "user"),
    ).toBeNull();
    expect(repository.listClientVisits).toHaveBeenCalledTimes(1);
  });

  it("keeps an expired hold inactive in the existing client-history view", async () => {
    const { service, repository } = createTestService();
    repository.listClientVisits.mockResolvedValueOnce([
      {
        id: "expired",
        startsAt: new Date(NOW.getTime() - 60_000),
        serviceName: "Corte",
        status: "expired",
        price: 5000,
      },
    ]);
    expect(
      await service.findClientRecord("a", "p", "5492984123456", "user"),
    ).toMatchObject({ visits: [{ status: "cancelled" }] });
  });

  it("returns an opaque demo transport key, resolves it inside scope, and refuses the raw phone key", async () => {
    vi.stubEnv("DEMO_CLERK_USER_ID", "user_demo");
    try {
      const { service, repository } = createTestService();
      const list = await service.clients("a", "p", "user_demo");
      const key = list.clients[0]?.key ?? "";
      expect(key).toMatch(/^demo:/);
      expect(key).toBe("demo:opaque-booking-id");
      expect(JSON.stringify(list)).not.toContain("5492984123456");
      expect(
        await service.findClientRecord("a", "p", key, "user_demo"),
      ).toMatchObject({ phone: "549298412••••", clientKey: "5492984123456" });
      expect(repository.listClientVisits).toHaveBeenCalledWith(
        "a",
        "p",
        "5492984123456",
      );
      expect(
        await service.findClientRecord("a", "p", "5492984123456", "user_demo"),
      ).toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("never adds the internal record id to a regular client DTO", async () => {
    const { service } = createTestService();
    const list = await service.clients("a", "p", "user_regular");
    expect(list.clients[0]).not.toHaveProperty("recordId");
  });

  it("opens and saves demo notes through the alias while persisting the canonical key", async () => {
    vi.stubEnv("DEMO_CLERK_USER_ID", "user_demo");
    try {
      const { service: booking } = createTestService();
      const repository = {
        findTimezone: vi
          .fn()
          .mockResolvedValue("America/Argentina/Buenos_Aires"),
        findNote: vi.fn().mockResolvedValue(null),
        saveNote: vi.fn(),
      };
      const clients = createClientsService({
        repository,
        bookings: { findClient: booking.findClientRecord },
      });
      const key =
        (await booking.clients("a", "p", "user_demo")).clients[0]?.key ?? "";
      const record = await clients.record("a", "p", key, "user_demo");
      expect(record.client).toEqual({ name: "Ana", phone: "549298412••••" });
      expect(JSON.stringify(record)).not.toContain("5492984123456");
      await clients.saveNote(
        "a",
        "p",
        { clientKey: key, note: "Tijera" },
        "user_demo",
      );
      expect(repository.saveNote).toHaveBeenCalledWith(
        "a",
        "p",
        "5492984123456",
        "Tijera",
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
