import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCallerFactory, createTRPCRouter } from "../../../trpc";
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

const createCaller = createCallerFactory(
  createTRPCRouter({ service: createServiceRouter() }),
);
const as = (userId: string | null): any =>
  createCaller({ auth: { userId }, db: {} } as any).service;

describe("service router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue({
      account: { id: "acc_1" },
      professional: { id: "pro_1" },
    });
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
});
