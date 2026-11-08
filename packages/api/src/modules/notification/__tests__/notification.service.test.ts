import { beforeEach, describe, expect, it, vi } from "vitest";

import { createNotificationService } from "../notification.service";

const NOW = new Date("2030-01-01T12:00:00Z");

const createTestService = () => {
  const repository = {
    insert: vi.fn(),
    listPage: vi.fn(),
    countUnread: vi.fn(),
    markRead: vi.fn(),
    markAllRead: vi.fn(),
  };
  const service = createNotificationService({
    repository,
    now: () => NOW,
  });
  return { service, repository };
};

const row = (id: string) => ({ id, title: "Nuevo turno" });

describe("notification service", () => {
  beforeEach(() => vi.resetAllMocks());

  it("record stores the notice for that barber", async () => {
    const { service, repository } = createTestService();
    const notice = {
      kind: "booking_created" as const,
      title: "Nuevo turno",
      body: "Juan · Corte",
      url: "/agenda?fecha=2030-01-02",
    };

    await service.record("acc_1", "pro_1", notice);

    expect(repository.insert).toHaveBeenCalledWith({
      accountId: "acc_1",
      professionalId: "pro_1",
      ...notice,
    });
  });

  it("list asks for one extra row to know whether there is a next page", async () => {
    const { service, repository } = createTestService();
    repository.listPage.mockResolvedValue([row("n1"), row("n2"), row("n3")]);

    const page = await service.list("acc_1", "pro_1", { limit: 2 });

    expect(repository.listPage).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      undefined,
      3,
    );
    expect(page).toEqual({ items: [row("n1"), row("n2")], nextCursor: "n2" });
  });

  it("list has no next cursor on the last page and passes the cursor on", async () => {
    const { service, repository } = createTestService();
    repository.listPage.mockResolvedValue([row("n3")]);

    const page = await service.list("acc_1", "pro_1", {
      cursor: "n2",
      limit: 2,
    });

    expect(repository.listPage).toHaveBeenCalledWith("acc_1", "pro_1", "n2", 3);
    expect(page).toEqual({ items: [row("n3")], nextCursor: null });
  });

  it("unreadCount, markRead and markAllRead are scoped to the barber", async () => {
    const { service, repository } = createTestService();
    repository.countUnread.mockResolvedValue(4);

    expect(await service.unreadCount("acc_1", "pro_1")).toBe(4);
    await service.markRead("acc_1", "pro_1", "n1");
    await service.markAllRead("acc_1", "pro_1");

    expect(repository.countUnread).toHaveBeenCalledWith("acc_1", "pro_1");
    expect(repository.markRead).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "n1",
      NOW,
    );
    expect(repository.markAllRead).toHaveBeenCalledWith("acc_1", "pro_1", NOW);
  });
});
