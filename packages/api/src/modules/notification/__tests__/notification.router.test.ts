import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  callerAs,
  professionalContext,
} from "../../../testing/professional-caller";
import { createNotificationRouter } from "../notification.router";

const mockService = vi.hoisted(() => ({
  record: vi.fn(),
  list: vi.fn(),
  unreadCount: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}));
const mockAccountRepo = vi.hoisted(() => ({
  findContextByClerkUserId: vi.fn(),
}));

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../../account/account.repository", () => ({
  createAccountRepository: vi.fn(() => mockAccountRepo),
}));
vi.mock("../notification.repository", () => ({
  createNotificationRepository: vi.fn(() => ({})),
}));
vi.mock("../notification.service", () => ({
  createNotificationService: vi.fn(() => mockService),
}));

const as = callerAs("notification", createNotificationRouter());
const ID = "3f2b8c1e-8d4a-4c7e-9b1a-2d5e6f7a8b9c";

describe("notification router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(
      professionalContext,
    );
  });

  it("list and unreadCount read the signed-in barber's rows only", async () => {
    mockService.list.mockResolvedValue({ items: [], nextCursor: null });
    mockService.unreadCount.mockResolvedValue(2);

    await as("user_1").list({ cursor: ID, accountId: "evil" });
    expect(await as("user_1").unreadCount()).toBe(2);

    expect(mockService.list).toHaveBeenCalledWith("acc_1", "pro_1", {
      cursor: ID,
      limit: 20,
    });
    expect(mockService.unreadCount).toHaveBeenCalledWith("acc_1", "pro_1");
  });

  it("markRead and markAllRead use the ids from context, never from input", async () => {
    await as("user_1").markRead({ id: ID, professionalId: "evil" });
    await as("user_1").markAllRead();

    expect(mockService.markRead).toHaveBeenCalledWith("acc_1", "pro_1", ID);
    expect(mockService.markAllRead).toHaveBeenCalledWith("acc_1", "pro_1");
  });

  it("rejects signed-out callers", async () => {
    await expect(as(null).unreadCount()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(as(null).markAllRead()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
});
