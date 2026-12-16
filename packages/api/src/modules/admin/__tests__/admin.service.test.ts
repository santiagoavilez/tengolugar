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
  plan: "basico" as const,
  bookings7d: 9,
  linkBookings7d: 4,
};

const createTestService = () => {
  const repository = {
    listAccounts: vi.fn(),
    extendAccess: vi.fn(),
    updateAccess: vi.fn(),
  };
  const users = vi.fn();
  const listMonthlyCosts = vi.fn().mockResolvedValue([]);
  const listMonthlyCopilotUsage = vi.fn().mockResolvedValue([]);
  const log = vi.fn();
  const service = createAdminService({
    repository,
    users,
    listMonthlyCosts,
    listMonthlyCopilotUsage,
    now: () => NOW,
    log,
  });
  return {
    service,
    repository,
    users,
    listMonthlyCosts,
    listMonthlyCopilotUsage,
    log,
  };
};

describe("admin service: list", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("lists every account with its access state, Clerk email and last activity", async () => {
    const { service, repository, users, listMonthlyCosts } =
      createTestService();
    repository.listAccounts.mockResolvedValue([ROW]);
    listMonthlyCosts.mockResolvedValue([
      { accountId: ROW.id, messages: 12, estimatedUsd: 0.3588 },
    ]);
    const lastActiveAt = new Date("2026-03-09T20:00:00Z");
    users.mockResolvedValue(
      new Map([["user_manuel", { email: "manuel@example.com", lastActiveAt }]]),
    );

    const [row] = await service.list();

    // Bookings created in the last 7 days.
    expect(repository.listAccounts).toHaveBeenCalledWith(until(-7));
    expect(listMonthlyCosts).toHaveBeenCalledWith(
      [ROW.id],
      new Date("2026-03-01T00:00:00Z"),
      new Date("2026-04-01T00:00:00Z"),
    );
    expect(users).toHaveBeenCalledWith(["user_manuel"]);
    expect(row).toEqual({
      ...ROW,
      state: "expiring",
      daysLeft: 3,
      effectivePlan: "pro",
      email: "manuel@example.com",
      lastActiveAt,
      whatsappThisMonth: { messages: 12, estimatedUsd: 0.3588 },
      copilotThisMonth: {
        calls: 0,
        unresolved: 0,
        tokens: 0,
        costUsd: 0,
        cards: 0,
        discarded: 0,
      },
    });
  });

  it("still lists the accounts when Clerk fails, without email or activity", async () => {
    const { service, repository, users, log } = createTestService();
    repository.listAccounts.mockResolvedValue([ROW]);
    users.mockRejectedValue(new Error("Clerk down"));

    const [row] = await service.list();

    expect(row).toMatchObject({
      email: null,
      lastActiveAt: null,
      whatsappThisMonth: { messages: 0, estimatedUsd: 0 },
    });
    expect(log).toHaveBeenCalled();
  });

  it("still lists the accounts when monthly WhatsApp costs are unavailable", async () => {
    const { service, repository, users, listMonthlyCosts, log } =
      createTestService();
    repository.listAccounts.mockResolvedValue([ROW]);
    users.mockResolvedValue(new Map());
    listMonthlyCosts.mockRejectedValue(
      new Error("WhatsApp message data is unavailable"),
    );

    await expect(service.list()).resolves.toMatchObject([
      { id: ROW.id, whatsappThisMonth: null },
    ]);
    expect(log).toHaveBeenCalledWith("admin: could not read WhatsApp costs");
  });

  it("lists copilot calls, tokens and cost per account for the current Buenos Aires month", async () => {
    const { service, repository, users, listMonthlyCopilotUsage } =
      createTestService();
    repository.listAccounts.mockResolvedValue([ROW, { ...ROW, id: "acc_2" }]);
    users.mockResolvedValue(new Map());
    listMonthlyCopilotUsage.mockResolvedValue([
      {
        accountId: ROW.id,
        calls: 2,
        unresolved: 1,
        tokens: 1650,
        costUsd: 0.0123,
        cards: 2,
        discarded: 1,
      },
    ]);

    await expect(service.list()).resolves.toMatchObject([
      {
        id: ROW.id,
        copilotThisMonth: {
          calls: 2,
          unresolved: 1,
          tokens: 1650,
          costUsd: 0.0123,
          cards: 2,
          discarded: 1,
        },
      },
      {
        id: "acc_2",
        copilotThisMonth: {
          calls: 0,
          unresolved: 0,
          tokens: 0,
          costUsd: 0,
          cards: 0,
          discarded: 0,
        },
      },
    ]);
    // The Buenos Aires month the copilot limits use, not the UTC one.
    expect(listMonthlyCopilotUsage).toHaveBeenCalledExactlyOnceWith(
      [ROW.id, "acc_2"],
      new Date("2026-03-01T03:00:00Z"),
      new Date("2026-04-01T03:00:00Z"),
    );
  });

  it("still lists the accounts when monthly copilot usage is unavailable", async () => {
    const { service, repository, users, listMonthlyCopilotUsage, log } =
      createTestService();
    repository.listAccounts.mockResolvedValue([ROW]);
    users.mockResolvedValue(new Map());
    const failure = new Error("usage unavailable");
    listMonthlyCopilotUsage.mockRejectedValue(failure);

    await expect(service.list()).resolves.toMatchObject([
      {
        id: ROW.id,
        copilotThisMonth: null,
        whatsappThisMonth: { messages: 0, estimatedUsd: 0 },
      },
    ]);
    expect(log).toHaveBeenCalledWith(
      "admin: could not read copilot usage",
      failure,
    );
  });
});

describe("admin service: actions", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("+30 días extends by the access period in one atomic repository update", async () => {
    const { service, repository } = createTestService();
    repository.extendAccess.mockResolvedValue({ id: "acc_1" });

    await service.extend("acc_1");

    expect(repository.extendAccess).toHaveBeenCalledWith("acc_1", 30);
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

  it("sets the paid plan by hand", async () => {
    const { service, repository } = createTestService();
    repository.updateAccess.mockResolvedValue({ id: "acc_1" });

    await service.setPlan("acc_1", "basico");

    expect(repository.updateAccess).toHaveBeenCalledWith("acc_1", {
      plan: "basico",
    });
  });

  it("answers NOT_FOUND for an unknown account", async () => {
    const { service, repository } = createTestService();
    repository.extendAccess.mockResolvedValue(null);
    repository.updateAccess.mockResolvedValue(null);

    await expect(service.extend("nope")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(service.suspend("nope")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
