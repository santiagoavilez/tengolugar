import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCallerFactory, createTRPCRouter } from "../../../trpc";
import { createProfessionalRouter } from "../professional.router";

const mockService = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  setActive: vi.fn(),
  me: vi.fn(),
}));

const uuid = "123e4567-e89b-42d3-a456-426614174000";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("@clerk/backend", () => ({
  createClerkClient: vi.fn(() => ({})),
}));
vi.mock("../../tenant/tenant.repository", () => ({
  createTenantRepository: vi.fn(() => ({})),
}));
vi.mock("../../tenant/tenant.service", () => ({
  createTenantService: vi.fn(() => ({ resolveTenantId: vi.fn() })),
}));
vi.mock("../professional.repository", () => ({
  createProfessionalRepository: vi.fn(() => ({})),
}));
vi.mock("../professional.service", () => ({
  createProfessionalService: vi.fn(() => mockService),
}));

const appRouter = createTRPCRouter({
  professional: createProfessionalRouter(),
});
const createCaller = createCallerFactory(appRouter);
const callerAs = (auth: object): any =>
  createCaller({ auth, db: {} } as any).professional;

describe("professional router", () => {
  let admin: any;
  let barber: any;

  beforeEach(() => {
    vi.clearAllMocks();
    admin = callerAs({ userId: "u1", orgId: "org_1", orgRole: "org:admin" });
    barber = callerAs({ userId: "u2", orgId: "org_1", orgRole: "org:member" });
  });

  it("list delegates with the org id for any member", async () => {
    mockService.list.mockResolvedValue([]);

    await barber.list();

    expect(mockService.list).toHaveBeenCalledWith("org_1");
  });

  it("me delegates with org and user id", async () => {
    mockService.me.mockResolvedValue(null);

    await barber.me();

    expect(mockService.me).toHaveBeenCalledWith("org_1", "u2");
  });

  it("create, update and setActive delegate with the org id", async () => {
    await admin.create({ slug: "juan", name: "Juan" });
    await admin.update({ id: uuid, data: { name: "N" } });
    await admin.setActive({ id: uuid, isActive: false });

    expect(mockService.create).toHaveBeenCalledWith(
      "org_1",
      expect.objectContaining({ slug: "juan" }),
    );
    expect(mockService.update).toHaveBeenCalledWith("org_1", uuid, {
      name: "N",
    });
    expect(mockService.setActive).toHaveBeenCalledWith("org_1", uuid, false);
  });

  it("a barber calling an admin procedure gets FORBIDDEN", async () => {
    await expect(
      barber.create({ slug: "juan", name: "Juan" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      barber.setActive({ id: uuid, isActive: false }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mockService.create).not.toHaveBeenCalled();
  });

  it("rejects callers without an active org", async () => {
    const noOrg = callerAs({ userId: "u1", orgId: undefined });

    await expect(noOrg.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
