import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  callerAs,
  professionalContext,
} from "../../../testing/professional-caller";
import { createServiceRouter } from "../service.router";

const mockService = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  setActive: vi.fn(),
}));
const mockAccountRepo = vi.hoisted(() => ({
  findContextByClerkUserId: vi.fn(),
}));

const uuid = "123e4567-e89b-42d3-a456-426614174000";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../../account/account.repository", () => ({
  createAccountRepository: vi.fn(() => mockAccountRepo),
}));
vi.mock("../service.repository", () => ({
  createServiceRepository: vi.fn(() => ({})),
}));
vi.mock("../service.service", () => ({
  createServiceService: vi.fn(() => mockService),
}));

const as = callerAs("service", createServiceRouter());

describe("service router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(
      professionalContext,
    );
  });

  it("delegates with the ids from context, never from input", async () => {
    const caller = as("user_1");

    await caller.list();
    await caller.create({
      name: "Corte",
      durationMin: 30,
      price: 8000,
      accountId: "evil",
      professionalId: "evil",
    } as any);
    await caller.update({ id: uuid, data: { price: 9000 } });
    await caller.setActive({ id: uuid, isActive: false });

    expect(mockService.list).toHaveBeenCalledWith("acc_1", "pro_1");
    expect(mockService.create).toHaveBeenCalledWith("acc_1", "pro_1", {
      name: "Corte",
      durationMin: 30,
      price: 8000,
    });
    expect(mockService.update).toHaveBeenCalledWith("acc_1", "pro_1", uuid, {
      price: 9000,
    });
    expect(mockService.setActive).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
      false,
    );
  });

  it("rejects unauthenticated callers", async () => {
    await expect(as(null).list()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(mockService.list).not.toHaveBeenCalled();
  });

  it("rejects callers that have not onboarded", async () => {
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(null);

    await expect(as("user_1").list()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("rejects every service mutation for the demo account", async () => {
    const previousDemoUserId = process.env.DEMO_CLERK_USER_ID;
    process.env.DEMO_CLERK_USER_ID = "user_demo";
    try {
      const caller = as("user_demo");
      await expect(
        caller.create({ name: "Corte", durationMin: 30, price: 8000 }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        caller.update({ id: uuid, data: { price: 9000 } }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        caller.setActive({ id: uuid, isActive: false }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(mockService.create).not.toHaveBeenCalled();
      expect(mockService.update).not.toHaveBeenCalled();
      expect(mockService.setActive).not.toHaveBeenCalled();
    } finally {
      if (previousDemoUserId === undefined)
        delete process.env.DEMO_CLERK_USER_ID;
      else process.env.DEMO_CLERK_USER_ID = previousDemoUserId;
    }
  });
});
