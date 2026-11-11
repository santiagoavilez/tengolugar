import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { callerAs } from "../../../testing/professional-caller";

const createSignInToken = vi.hoisted(() => vi.fn());

const hit = vi.hoisted(() => vi.fn((_key: string) => Promise.resolve(1)));
vi.mock("../../rate-limit/rate-limit.repository", () => ({
  createRateLimitRepository: vi.fn(() => ({ hit })),
}));
vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("@clerk/backend", () => ({
  createClerkClient: vi.fn(() => ({ signInTokens: { createSignInToken } })),
}));
vi.mock("../demo.repository", () => ({
  createDemoRepository: vi.fn(() => ({
    seedDemoAccountIfMissing: vi.fn().mockResolvedValue({ seeded: false }),
  })),
}));

const { createDemoRouter } = await import("../demo.router");
const as = callerAs("demo", createDemoRouter());

describe("demo router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("startSession mints a one-minute sign-in ticket for the demo user only", async () => {
    vi.stubEnv("DEMO_CLERK_USER_ID", "user_demo");
    createSignInToken.mockResolvedValue({ token: "tkt_123" });

    const result = await as(null).startSession();

    expect(result).toEqual({ ticket: "tkt_123" });
    expect(createSignInToken).toHaveBeenCalledWith({
      userId: "user_demo",
      expiresInSeconds: 60,
    });
  });

  it("startSession ignores any user id sent by the visitor", async () => {
    vi.stubEnv("DEMO_CLERK_USER_ID", "user_demo");
    createSignInToken.mockResolvedValue({ token: "tkt_123" });

    await as(null).startSession({ userId: "user_victim" });

    expect(createSignInToken).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user_demo" }),
    );
  });

  it("startSession mints no ticket over the per-IP limit", async () => {
    vi.stubEnv("DEMO_CLERK_USER_ID", "user_demo");
    hit.mockResolvedValueOnce(21);

    await expect(as(null).startSession()).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    expect(createSignInToken).not.toHaveBeenCalled();
    expect(hit).toHaveBeenCalledWith("demoSession:unknown", expect.any(Date));
  });

  it("startSession says the demo is not available while it is off", async () => {
    vi.stubEnv("DEMO_CLERK_USER_ID", "");

    await expect(as(null).startSession()).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "La demo no está disponible",
    });
    expect(createSignInToken).not.toHaveBeenCalled();
  });
});
