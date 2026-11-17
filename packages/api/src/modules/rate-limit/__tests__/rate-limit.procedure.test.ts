import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createCallerFactory, createTRPCRouter } from "../../../trpc";
import {
  rateLimitedProcedure,
  userRateLimitedProcedure,
} from "../rate-limit.procedure";
import { RATE_LIMITS } from "../rate-limit.service";

const hit = vi.hoisted(() => vi.fn());

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../rate-limit.repository", () => ({
  createRateLimitRepository: () => ({ hit, deleteBefore: vi.fn() }),
}));

const resolve = vi.fn();
const rule = RATE_LIMITS.bookingCreate;
const router = createTRPCRouter({
  act: rateLimitedProcedure(rule).mutation(resolve),
});
const createCaller = createCallerFactory(router);
const caller = () =>
  createCaller({ auth: { userId: null }, db: {}, ip: "1.2.3.4" } as any);

describe("rateLimitedProcedure", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockReturnValue();
    resolve.mockReturnValue("ok");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("counts the rule and context IP before running the resolver", async () => {
    hit.mockResolvedValue(rule.limit);

    await expect(caller().act()).resolves.toBe("ok");

    expect(hit).toHaveBeenCalledWith(`${rule.name}:1.2.3.4`, expect.any(Date));
    expect(resolve).toHaveBeenCalledOnce();
  });

  it("refuses over the limit without running the resolver", async () => {
    hit.mockResolvedValue(rule.limit + 1);

    await expect(caller().act()).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    expect(resolve).not.toHaveBeenCalled();
  });

  it("refuses a counter failure without running the resolver", async () => {
    hit.mockRejectedValue(new Error("counter unavailable"));

    await expect(caller().act()).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
    expect(resolve).not.toHaveBeenCalled();
  });
});

describe("userRateLimitedProcedure", () => {
  const userRule = RATE_LIMITS.signupCodeRequest;
  const userRouter = createTRPCRouter({
    act: userRateLimitedProcedure(userRule).mutation(resolve),
  });
  const userCaller = (userId: string | null) =>
    createCallerFactory(userRouter)({
      auth: { userId },
      db: {},
      ip: "1.2.3.4",
    } as any);

  beforeEach(() => {
    vi.resetAllMocks();
    resolve.mockReturnValue("ok");
  });

  it("counts the rule per signed-in user, not per IP", async () => {
    hit.mockResolvedValue(userRule.limit);

    await expect(userCaller("user_a").act()).resolves.toBe("ok");

    expect(hit).toHaveBeenCalledWith(
      `${userRule.name}:user:user_a`,
      expect.any(Date),
    );
  });

  it("refuses over the limit without running the resolver", async () => {
    hit.mockResolvedValue(userRule.limit + 1);

    await expect(userCaller("user_a").act()).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    expect(resolve).not.toHaveBeenCalled();
  });

  it("refuses a caller without a session before counting", async () => {
    await expect(userCaller(null).act()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(hit).not.toHaveBeenCalled();
  });
});
