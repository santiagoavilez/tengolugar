import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCallerFactory, createTRPCRouter } from "../../../trpc";
import { createServiceRouter } from "../service.router";

const mockService = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  setActive: vi.fn(),
  setOffering: vi.fn(),
  removeOffering: vi.fn(),
  listOfferings: vi.fn(),
}));

const uuid = "123e4567-e89b-42d3-a456-426614174000";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../../tenant/tenant.repository", () => ({
  createTenantRepository: vi.fn(() => ({})),
}));
vi.mock("../../tenant/tenant.service", () => ({
  createTenantService: vi.fn(() => ({ resolveTenantId: vi.fn() })),
}));
vi.mock("../../professional/professional.repository", () => ({
  createProfessionalRepository: vi.fn(() => ({ findById: vi.fn() })),
}));
vi.mock("../service.repository", () => ({
  createServiceRepository: vi.fn(() => ({})),
}));
vi.mock("../service.service", () => ({
  createServiceService: vi.fn(() => mockService),
}));

const appRouter = createTRPCRouter({ service: createServiceRouter() });
const createCaller = createCallerFactory(appRouter);
const callerAs = (auth: object): any =>
  createCaller({ auth, db: {} } as any).service;

describe("service router", () => {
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

  it("listOfferings is readable by any member", async () => {
    await barber.listOfferings({ serviceId: uuid });

    expect(mockService.listOfferings).toHaveBeenCalledWith("org_1", {
      serviceId: uuid,
    });
  });

  it("admin mutations delegate with the org id", async () => {
    await admin.create({ name: "Corte" });
    await admin.update({ id: uuid, data: { name: "N" } });
    await admin.setActive({ id: uuid, isActive: false });
    await admin.setOffering({
      professionalId: uuid,
      serviceId: uuid,
      durationMin: 30,
      price: 5000,
    });
    await admin.removeOffering({ professionalId: uuid, serviceId: uuid });

    expect(mockService.create).toHaveBeenCalledWith(
      "org_1",
      expect.objectContaining({ name: "Corte" }),
    );
    expect(mockService.update).toHaveBeenCalledWith("org_1", uuid, {
      name: "N",
    });
    expect(mockService.setActive).toHaveBeenCalledWith("org_1", uuid, false);
    expect(mockService.setOffering).toHaveBeenCalledWith(
      "org_1",
      expect.objectContaining({ durationMin: 30 }),
    );
    expect(mockService.removeOffering).toHaveBeenCalledWith("org_1", {
      professionalId: uuid,
      serviceId: uuid,
    });
  });

  it("a barber calling an admin procedure gets FORBIDDEN", async () => {
    await expect(barber.create({ name: "Corte" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      barber.setOffering({
        professionalId: uuid,
        serviceId: uuid,
        durationMin: 30,
        price: 1,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mockService.create).not.toHaveBeenCalled();
  });

  it("rejects callers without an active org", async () => {
    const noOrg = callerAs({ userId: "u1", orgId: undefined });

    await expect(noOrg.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
