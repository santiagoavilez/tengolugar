import { beforeEach, describe, expect, it, vi } from "vitest";

import { ACCESS_EXPIRED } from "../auth/access";
import {
  createCallerFactory,
  createProfessionalProcedure,
  createTRPCRouter,
} from "../trpc";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));

const DAY = 86_400_000;
const daysFromNow = (days: number) => new Date(Date.now() + days * DAY);
const access = (days: number, accessStatus = "trial") => ({
  accessStatus,
  accessUntil: daysFromNow(days),
  plan: "basico",
});
const resolved = (days = 30, accessStatus = "trial") => ({
  accountId: "acc_1",
  professionalId: "pro_1",
  access: access(days, accessStatus),
});

const resolve = vi.fn();
const router = createTRPCRouter({
  whoami: createProfessionalProcedure(resolve).query(({ ctx }) => ({
    accountId: ctx.accountId,
    professionalId: ctx.professionalId,
  })),
  plan: createProfessionalProcedure(resolve).query(({ ctx }) => ctx.plan),
  save: createProfessionalProcedure(resolve).mutation(() => "saved"),
  saveAnyway: createProfessionalProcedure(resolve, {
    allowExpired: true,
  }).mutation(() => "saved"),
});
const createCaller = createCallerFactory(router);
const as = (userId: string | null) =>
  createCaller({ auth: { userId }, db: {} } as any);

describe("professionalProcedure", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("adds accountId and professionalId resolved from the Clerk user", async () => {
    resolve.mockResolvedValue(resolved());

    const result = await as("user_1").whoami();

    expect(resolve).toHaveBeenCalledWith("user_1", expect.anything());
    expect(result).toEqual({ accountId: "acc_1", professionalId: "pro_1" });
  });

  it.each([
    ["a running trial", resolved(), "pro"],
    ["paid access", resolved(30, "active"), "basico"],
    ["a lapsed trial", resolved(-1), "free"],
  ] as const)("puts the plan of %s in the context", async (_, found, plan) => {
    resolve.mockResolvedValue(found);
    expect(await as("user_1").plan()).toBe(plan);
  });

  it("records the accountId in the context's error tags", async () => {
    resolve.mockResolvedValue(resolved());
    const errorTags: Record<string, string> = {};

    await createCaller({
      auth: { userId: "user_1" },
      db: {},
      errorTags,
    } as any).whoami();

    expect(errorTags).toEqual({ accountId: "acc_1" });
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

  describe("access (read-only once suspended)", () => {
    it("refuses a mutation of a suspended account with ACCESS_EXPIRED", async () => {
      resolve.mockResolvedValue(resolved(-11, "suspended"));

      const error = await as("user_1")
        .save()
        .catch((e: unknown) => e);

      expect(error).toMatchObject({
        code: "FORBIDDEN",
        message:
          "Tu cuenta está en solo lectura. Escribinos por WhatsApp para seguir.",
      });
      expect((error as { cause?: unknown }).cause).toMatchObject({
        reason: ACCESS_EXPIRED,
      });
    });

    it("refuses a mutation of a suspended account with days left", async () => {
      resolve.mockResolvedValue(resolved(20, "suspended"));

      await expect(as("user_1").save()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    });

    it("lets a lapsed account (Free plan) keep writing", async () => {
      resolve.mockResolvedValue(resolved(-11));

      await expect(as("user_1").save()).resolves.toBe("saved");
    });

    it("still answers queries of a suspended account", async () => {
      resolve.mockResolvedValue(resolved(-11, "suspended"));

      await expect(as("user_1").whoami()).resolves.toEqual({
        accountId: "acc_1",
        professionalId: "pro_1",
      });
    });

    it("lets mutations through during the grace days", async () => {
      resolve.mockResolvedValue(resolved(-2));

      await expect(as("user_1").save()).resolves.toBe("saved");
    });

    it("lets an allowExpired mutation through when suspended", async () => {
      resolve.mockResolvedValue(resolved(-11, "suspended"));

      await expect(as("user_1").saveAnyway()).resolves.toBe("saved");
    });
  });
});
