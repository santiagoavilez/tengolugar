import { beforeEach, describe, expect, it, vi } from "vitest";

import { ScheduleConflictError } from "@acme/db";

import { createScheduleService } from "../schedule.service";

const createTestService = () => {
  const repository = {
    listWeekly: vi.fn(),
    replaceWeekly: vi.fn(),
    listExceptions: vi.fn(),
    insertException: vi.fn(),
    deleteException: vi.fn(),
  };
  const service = createScheduleService({ repository });
  return { service, repository };
};

const shift = (dayOfWeek: number, startMinute: number, endMinute: number) => ({
  dayOfWeek,
  startMinute,
  endMinute,
});

describe("schedule service", () => {
  it("returns a Spanish conflict when a booking wins the exception race", async () => {
    const { service, repository } = createTestService();
    repository.insertException.mockRejectedValue(new ScheduleConflictError());
    const startsAt = new Date();
    await expect(
      service.createException("a", "p", {
        kind: "break",
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60_000),
      }),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Ese horario ya tiene un turno o bloqueo",
    });
  });
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("getWeekly and listExceptions are scoped by account and professional", async () => {
    const { service, repository } = createTestService();
    repository.listWeekly.mockResolvedValue([{ id: "w1" }]);
    repository.listExceptions.mockResolvedValue([{ id: "e1" }]);
    const from = new Date("2026-12-01T00:00:00Z");
    const to = new Date("2026-12-31T00:00:00Z");

    expect(await service.getWeekly("a", "p")).toEqual([{ id: "w1" }]);
    expect(await service.listExceptions("a", "p", from, to)).toEqual([
      { id: "e1" },
    ]);

    expect(repository.listWeekly).toHaveBeenCalledWith("a", "p");
    expect(repository.listExceptions).toHaveBeenCalledWith("a", "p", from, to);
  });

  it("setWeekly replaces the week for the caller's account and professional", async () => {
    const { service, repository } = createTestService();
    const rows = [shift(1, 540, 780), shift(1, 900, 1200), shift(2, 540, 780)];
    repository.replaceWeekly.mockResolvedValue(rows);

    expect(await service.setWeekly("a", "p", rows)).toEqual(rows);
    expect(repository.replaceWeekly).toHaveBeenCalledWith("a", "p", rows);
  });

  it("setWeekly accepts an empty week (clears the schedule)", async () => {
    const { service, repository } = createTestService();
    repository.replaceWeekly.mockResolvedValue([]);

    await service.setWeekly("a", "p", []);

    expect(repository.replaceWeekly).toHaveBeenCalledWith("a", "p", []);
  });

  it("setWeekly allows adjacent (touching) shifts on the same day", async () => {
    const { service, repository } = createTestService();
    const rows = [shift(1, 780, 1080), shift(1, 540, 780)];
    repository.replaceWeekly.mockResolvedValue(rows);

    await expect(service.setWeekly("a", "p", rows)).resolves.toBeDefined();
  });

  it("setWeekly allows the same hours on different days", async () => {
    const { service, repository } = createTestService();
    repository.replaceWeekly.mockResolvedValue([]);

    await service.setWeekly("a", "p", [shift(1, 540, 780), shift(2, 540, 780)]);

    expect(repository.replaceWeekly).toHaveBeenCalled();
  });

  it.each([
    ["partial overlap", [shift(1, 540, 800), shift(1, 780, 1080)]],
    ["containment", [shift(1, 540, 1080), shift(1, 600, 700)]],
    ["identical rows", [shift(3, 540, 780), shift(3, 540, 780)]],
    [
      "overlap with a non-adjacent row",
      [shift(1, 540, 1080), shift(1, 600, 700), shift(1, 720, 800)],
    ],
  ])(
    "setWeekly rejects %s with BAD_REQUEST and writes nothing",
    async (_name, rows) => {
      const { service, repository } = createTestService();

      await expect(service.setWeekly("a", "p", rows)).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Los horarios de un mismo día no pueden superponerse",
      });
      expect(repository.replaceWeekly).not.toHaveBeenCalled();
    },
  );

  it("createException passes the ids from the caller and the input", async () => {
    const { service, repository } = createTestService();
    const input = {
      kind: "vacation" as const,
      startsAt: new Date("2026-12-24T00:00:00Z"),
      endsAt: new Date("2027-01-05T00:00:00Z"),
      note: "Vacaciones",
    };
    repository.insertException.mockResolvedValue({ id: "e1" });

    expect(await service.createException("a", "p", input)).toEqual({
      id: "e1",
    });
    expect(repository.insertException).toHaveBeenCalledWith("a", "p", input);
  });

  it("deleteException deletes the caller's own exception", async () => {
    const { service, repository } = createTestService();
    repository.deleteException.mockResolvedValue(true);

    await service.deleteException("a", "p", "e1");

    expect(repository.deleteException).toHaveBeenCalledWith("a", "p", "e1");
  });

  it("another account's or barber's exception id is NOT_FOUND", async () => {
    const { service, repository } = createTestService();
    repository.deleteException.mockResolvedValue(false);

    await expect(
      service.deleteException("a", "p", "foreign"),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "Excepción no encontrada",
    });
  });
});
