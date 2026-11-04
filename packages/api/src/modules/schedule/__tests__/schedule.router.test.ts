import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCallerFactory, createTRPCRouter } from "../../../trpc";
import { createScheduleRouter } from "../schedule.router";

const mockService = vi.hoisted(() => ({
  getWeekly: vi.fn(),
  setWeekly: vi.fn(),
  listExceptions: vi.fn(),
  createException: vi.fn(),
  deleteException: vi.fn(),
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
vi.mock("../schedule.repository", () => ({
  createScheduleRepository: vi.fn(() => ({})),
}));
vi.mock("../schedule.service", () => ({
  createScheduleService: vi.fn(() => mockService),
}));

const createCaller = createCallerFactory(
  createTRPCRouter({ schedule: createScheduleRouter() }),
);
const as = (userId: string | null): any =>
  createCaller({ auth: { userId }, db: {} } as any).schedule;

describe("schedule router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue({
      account: { id: "acc_1" },
      professional: { id: "pro_1" },
    });
  });

  it("delegates with the ids from context, never from input", async () => {
    const caller = as("user_1");
    const shift = { dayOfWeek: 1, startMinute: 540, endMinute: 780 };
    const from = new Date("2026-12-01T00:00:00Z");
    const to = new Date("2026-12-31T00:00:00Z");
    const exception = {
      kind: "break" as const,
      startsAt: new Date("2026-12-01T10:00:00Z"),
      endsAt: new Date("2026-12-01T11:00:00Z"),
      note: null,
    };

    await caller.getWeekly();
    await caller.setWeekly({
      rows: [{ ...shift, accountId: "evil", professionalId: "evil" }],
    });
    await caller.listExceptions({ from, to });
    await caller.createException({
      ...exception,
      accountId: "evil",
      professionalId: "evil",
    });
    await caller.deleteException({ id: uuid });

    expect(mockService.getWeekly).toHaveBeenCalledWith("acc_1", "pro_1");
    expect(mockService.setWeekly).toHaveBeenCalledWith("acc_1", "pro_1", [
      shift,
    ]);
    expect(mockService.listExceptions).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      from,
      to,
    );
    expect(mockService.createException).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      exception,
    );
    expect(mockService.deleteException).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
    );
  });

  it("rejects invalid input before reaching the service", async () => {
    await expect(
      as("user_1").setWeekly({
        rows: [{ dayOfWeek: 1, startMinute: 780, endMinute: 540 }],
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.setWeekly).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated callers", async () => {
    await expect(as(null).getWeekly()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(mockService.getWeekly).not.toHaveBeenCalled();
  });

  it("rejects callers that have not onboarded", async () => {
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(null);

    await expect(as("user_1").getWeekly()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    await expect(
      as("user_1").deleteException({ id: uuid }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(mockService.deleteException).not.toHaveBeenCalled();
  });
});
