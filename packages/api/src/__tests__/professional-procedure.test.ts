import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  createCallerFactory,
  createProfessionalProcedure,
  createTRPCRouter,
} from "../trpc";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));

const resolve = vi.fn();
const router = createTRPCRouter({
  whoami: createProfessionalProcedure(resolve).query(({ ctx }) => ({
    accountId: ctx.accountId,
    professionalId: ctx.professionalId,
  })),
});
const createCaller = createCallerFactory(router);
const as = (userId: string | null) =>
  createCaller({ auth: { userId }, db: {} } as any);

describe("professionalProcedure", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("adds accountId and professionalId resolved from the Clerk user", async () => {
    resolve.mockResolvedValue({ accountId: "acc_1", professionalId: "pro_1" });

    const result = await as("user_1").whoami();

    expect(resolve).toHaveBeenCalledWith("user_1", expect.anything());
    expect(result).toEqual({ accountId: "acc_1", professionalId: "pro_1" });
  });

  it("fails with PRECONDITION_FAILED before onboarding", async () => {
    resolve.mockResolvedValue(null);

    await expect(as("user_1").whoami()).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "Todavía no creaste tu cuenta",
    });
  });

  it("fails with UNAUTHORIZED and never resolves when signed out", async () => {
    await expect(as(null).whoami()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(resolve).not.toHaveBeenCalled();
  });
});
