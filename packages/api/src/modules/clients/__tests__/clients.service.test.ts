import { beforeEach, describe, expect, it, vi } from "vitest";

import { createClientsService } from "../clients.service";

const createTestService = () => {
  const repository = {
    findTimezone: vi.fn(),
    findNote: vi.fn(),
    saveNote: vi.fn(),
  };
  const bookings = { findClient: vi.fn() };
  repository.findTimezone.mockResolvedValue("America/Argentina/Buenos_Aires");
  repository.findNote.mockResolvedValue(null);
  const service = createClientsService({ repository, bookings });
  return { repository, bookings, service };
};
const client = {
  clientKey: "5492984123456",
  name: "Ana",
  phone: "549298412••••",
  visits: [
    {
      id: "b",
      startsAt: new Date("2026-11-13T01:30:00Z"),
      serviceName: "Corte",
      status: "completed" as const,
      price: 5000,
    },
  ],
};

describe("client records service", () => {
  beforeEach(() => vi.resetAllMocks());

  it("returns only the masked identity, note, history and account zone", async () => {
    const { service, bookings, repository } = createTestService();
    bookings.findClient.mockResolvedValue(client);
    repository.findNote.mockResolvedValue({ note: "Tijera" });
    expect(await service.record("a", "p", "demo:opaque", "demo")).toEqual({
      timezone: "America/Argentina/Buenos_Aires",
      client: { name: "Ana", phone: "549298412••••" },
      note: "Tijera",
      visits: client.visits,
    });
    expect(bookings.findClient).toHaveBeenCalledWith(
      "a",
      "p",
      "demo:opaque",
      "demo",
    );
    expect(repository.findNote).toHaveBeenCalledWith(
      "a",
      "p",
      client.clientKey,
    );
  });

  it("returns an empty record for another barber's or an unknown key without reading notes", async () => {
    const { service, bookings, repository } = createTestService();
    bookings.findClient.mockResolvedValue(null);
    expect(await service.record("a", "p", "foreign", "user")).toMatchObject({
      client: null,
      note: "",
      visits: [],
    });
    expect(repository.findNote).not.toHaveBeenCalled();
  });

  it("saves and clears explicitly using the canonical scoped key, including in the demo", async () => {
    const { service, bookings, repository } = createTestService();
    bookings.findClient.mockResolvedValue(client);
    for (const note of ["Tijera", "", "x".repeat(1000)]) {
      await service.saveNote(
        "a",
        "p",
        { clientKey: "demo:opaque", note },
        "demo",
      );
      expect(repository.saveNote).toHaveBeenLastCalledWith(
        "a",
        "p",
        client.clientKey,
        note,
      );
    }
  });

  it("cannot create notes for a key without this barber's appointments", async () => {
    const { service, bookings, repository } = createTestService();
    bookings.findClient.mockResolvedValue(null);
    await expect(
      service.saveNote(
        "a",
        "p",
        { clientKey: "foreign", note: "secret" },
        "user",
      ),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(repository.saveNote).not.toHaveBeenCalled();
  });
});
