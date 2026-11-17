import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAdminService } from "../admin.service";

// `now` is injected: these fixed dates never meet the real clock.
const NOW = new Date("2026-03-10T15:00:00Z");
const DAY = 86_400_000;
const until = (days: number) => new Date(NOW.getTime() + days * DAY);

const ROW = {
  id: "acc_1",
  kind: "individual" as const,
  name: "Manuel",
  ownerClerkUserId: "user_manuel",
  whatsapp: "5492984123456",
  slug: "manuel",
  createdAt: new Date("2026-02-01T12:00:00Z"),
  accessStatus: "trial" as const,
  accessUntil: until(3),
  bookings7d: 9,
  linkBookings7d: 4,
};

const createTestService = () => {
  const repository = {
    listAccounts: vi.fn(),
    findAccess: vi.fn(),
    updateAccess: vi.fn(),
  };
  const users = vi.fn();
  const log = vi.fn();
  const service = createAdminService({
    repository,
    users,
    now: () => NOW,
    log,
  });
  return { service, repository, users, log };
};

describe("admin service: list", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("lists every account with its access state, Clerk email and last activity", async () => {
    const { service, repository, users } = createTestService();
    repository.listAccounts.mockResolvedValue([ROW]);
    const lastActiveAt = new Date("2026-03-09T20:00:00Z");
    users.mockResolvedValue(
      new Map([["user_manuel", { email: "manuel@example.com", lastActiveAt }]]),
    );

    const [row] = await service.list();

    // Bookings created in the last 7 days.
    expect(repository.listAccounts).toHaveBeenCalledWith(until(-7));
    expect(users).toHaveBeenCalledWith(["user_manuel"]);
    expect(row).toEqual({
      ...ROW,
      state: "expiring",
      daysLeft: 3,
      email: "manuel@example.com",
      lastActiveAt,
    });
  });

  it("still lists the accounts when Clerk fails, without email or activity", async () => {
    const { service, repository, users, log } = createTestService();
    repository.listAccounts.mockResolvedValue([ROW]);
    users.mockRejectedValue(new Error("Clerk down"));

    const [row] = await service.list();

    expect(row).toMatchObject({ email: null, lastActiveAt: null });
    expect(log).toHaveBeenCalled();
  });
});

describe("admin service: actions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("+30 días extends from the current end while it is still ahead, and activates", async () => {
    const { service, repository } = createTestService();
    repository.findAccess.mockResolvedValue(ROW);
    repository.updateAccess.mockResolvedValue({ id: "acc_1" });

    await service.extend("acc_1");

    expect(repository.updateAccess).toHaveBeenCalledWith("acc_1", {
      accessStatus: "active",
      accessUntil: until(33),
    });
  });

  it("+30 días extends from now once the end has passed", async () => {
    const { service, repository } = createTestService();
    repository.findAccess.mockResolvedValue({ ...ROW, accessUntil: until(-9) });
    repository.updateAccess.mockResolvedValue({ id: "acc_1" });

    await service.extend("acc_1");

    expect(repository.updateAccess).toHaveBeenCalledWith("acc_1", {
      accessStatus: "active",
      accessUntil: until(30),
    });
  });

  it("suspends, reactivates and sets the date by hand", async () => {
    const { service, repository } = createTestService();
    repository.updateAccess.mockResolvedValue({ id: "acc_1" });
    const date = new Date("2026-04-01T03:00:00Z");

    await service.suspend("acc_1");
    await service.reactivate("acc_1");
    await service.setUntil("acc_1", date);

    expect(repository.updateAccess.mock.calls).toEqual([
      ["acc_1", { accessStatus: "suspended" }],
      ["acc_1", { accessStatus: "active" }],
      ["acc_1", { accessUntil: date }],
    ]);
  });

  it("answers NOT_FOUND for an unknown account", async () => {
    const { service, repository } = createTestService();
    repository.findAccess.mockResolvedValue(null);
    repository.updateAccess.mockResolvedValue(null);

    await expect(service.extend("nope")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(service.suspend("nope")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
