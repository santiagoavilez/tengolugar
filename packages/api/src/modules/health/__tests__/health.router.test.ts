import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCallerFactory, createTRPCRouter } from "../../../trpc";
import { createHealthRouter } from "../health.router";

const mockService = vi.hoisted(() => ({
  check: vi.fn(),
}));

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../health.service", () => ({
  createHealthService: vi.fn(() => mockService),
}));

const appRouter = createTRPCRouter({ health: createHealthRouter() });
const createCaller = createCallerFactory(appRouter);

describe("health router - happy path", () => {
  let health: any;

  beforeEach(() => {
    vi.clearAllMocks();
    // Public procedure: an anonymous caller must work.
    health = createCaller({ auth: { userId: null }, db: {} } as any).health;
  });

  it("check delegates to service.check", async () => {
    const expected = { status: "ok", timestamp: "2026-11-03T12:00:00.000Z" };
    mockService.check.mockReturnValue(expected);

    const result = await health.check();

    expect(mockService.check).toHaveBeenCalledTimes(1);
    expect(result).toEqual(expected);
  });
});
