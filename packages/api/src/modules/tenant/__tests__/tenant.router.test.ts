import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCallerFactory, createTRPCRouter } from "../../../trpc";
import { createTenantRouter } from "../tenant.router";

const mockService = vi.hoisted(() => ({
  current: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  resolveTenantId: vi.fn(),
}));

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../tenant.repository", () => ({
  createTenantRepository: vi.fn(() => ({})),
}));
vi.mock("../tenant.service", () => ({
  createTenantService: vi.fn(() => mockService),
}));

const appRouter = createTRPCRouter({ tenant: createTenantRouter() });
const createCaller = createCallerFactory(appRouter);
const callerAs = (auth: object): any =>
  createCaller({ auth, db: {} } as any).tenant;

describe("tenant router", () => {
  let admin: any;
  let barber: any;

  beforeEach(() => {
    vi.clearAllMocks();
    admin = callerAs({ userId: "u1", orgId: "org_1", orgRole: "org:admin" });
    barber = callerAs({ userId: "u2", orgId: "org_1", orgRole: "org:member" });
  });

  it("current delegates with the org id for any member", async () => {
    mockService.current.mockResolvedValue({ id: "t1" });

    expect(await barber.current()).toEqual({ id: "t1" });
    expect(mockService.current).toHaveBeenCalledWith("org_1");
  });

  it("create delegates with the org id", async () => {
    mockService.create.mockResolvedValue({ id: "t1" });

    await admin.create({ name: "B", slug: "b" });

    expect(mockService.create).toHaveBeenCalledWith(
      "org_1",
      expect.objectContaining({ name: "B", slug: "b" }),
    );
  });

  it("update delegates with the org id", async () => {
    mockService.update.mockResolvedValue({ id: "t1" });

    await admin.update({ holdMinutes: 15 });

    expect(mockService.update).toHaveBeenCalledWith("org_1", {
      holdMinutes: 15,
    });
  });

  it("a barber cannot create or update", async () => {
    await expect(barber.create({ name: "B", slug: "b" })).rejects.toMatchObject(
      { code: "FORBIDDEN" },
    );
    await expect(barber.update({ name: "N" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    expect(mockService.create).not.toHaveBeenCalled();
  });

  it("rejects callers without an active org", async () => {
    const noOrg = callerAs({ userId: "u1", orgId: undefined });

    await expect(noOrg.current()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
