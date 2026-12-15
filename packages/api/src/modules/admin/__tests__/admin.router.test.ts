import { beforeEach, describe, expect, it, vi } from "vitest";

import { callerAs } from "../../../testing/professional-caller";
import { createAdminRouter } from "../admin.router";

const mockService = vi.hoisted(() => ({
  list: vi.fn(),
  extend: vi.fn(),
  suspend: vi.fn(),
  reactivate: vi.fn(),
  setUntil: vi.fn(),
  setPlan: vi.fn(),
}));

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("@clerk/backend", () => ({ createClerkClient: vi.fn(() => ({})) }));
vi.mock("../admin.repository", () => ({
  createAdminRepository: vi.fn(() => ({})),
}));
vi.mock("../admin.service", () => ({
  createAdminService: vi.fn(() => mockService),
}));

const as = callerAs("admin", createAdminRouter());
const accountId = "123e4567-e89b-42d3-a456-426614174000";

describe("admin router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("ADMIN_USER_IDS", "user_admin");
  });

  it("delegates every action for an admin", async () => {
    const caller = as("user_admin");
    const accessUntil = new Date("2026-04-01T03:00:00Z");
    const rows = [
      {
        id: accountId,
        whatsappThisMonth: { messages: 12, estimatedUsd: 0.3588 },
      },
    ];
    mockService.list.mockResolvedValue(rows);

    await expect(caller.accounts()).resolves.toEqual(rows);
    await caller.extend({ accountId });
    await caller.suspend({ accountId });
    await caller.reactivate({ accountId });
    await caller.setUntil({ accountId, accessUntil });
    await caller.setPlan({ accountId, plan: "pro" });

    expect(mockService.list).toHaveBeenCalled();
    expect(mockService.extend).toHaveBeenCalledWith(accountId);
    expect(mockService.suspend).toHaveBeenCalledWith(accountId);
    expect(mockService.reactivate).toHaveBeenCalledWith(accountId);
    expect(mockService.setUntil).toHaveBeenCalledWith(accountId, accessUntil);
    expect(mockService.setPlan).toHaveBeenCalledWith(accountId, "pro");
  });

  it("refuses a plan that is not sold (Free is derived, never set)", async () => {
    await expect(
      as("user_admin").setPlan({ accountId, plan: "free" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.setPlan).not.toHaveBeenCalled();
  });

  it("answers NOT_FOUND to a barber and never reaches the service", async () => {
    const caller = as("user_barber");

    await expect(caller.accounts()).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.extend({ accountId })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(mockService.list).not.toHaveBeenCalled();
    expect(mockService.extend).not.toHaveBeenCalled();
  });
});
