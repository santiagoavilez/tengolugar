import { TRPCError } from "@trpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTenantService } from "../tenant.service";

const createTestService = () => {
  const repository = {
    findByOrgId: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
  };
  const service = createTenantService({ repository: repository });
  return { service, repository };
};

const uniqueViolation = Object.assign(new Error("dup"), { code: "23505" });

describe("tenant service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("current returns the tenant of the org or null", async () => {
    const { service, repository } = createTestService();
    repository.findByOrgId.mockResolvedValueOnce({ id: "t1" });
    repository.findByOrgId.mockResolvedValueOnce(null);

    expect(await service.current("org_1")).toEqual({ id: "t1" });
    expect(await service.current("org_2")).toBeNull();
    expect(repository.findByOrgId).toHaveBeenCalledWith("org_1");
  });

  it("create inserts bound to the org", async () => {
    const { service, repository } = createTestService();
    repository.findByOrgId.mockResolvedValue(null);
    repository.insert.mockResolvedValue({ id: "t1" });

    await service.create("org_1", { name: "B", slug: "b" } as any);

    expect(repository.insert).toHaveBeenCalledWith({
      name: "B",
      slug: "b",
      clerkOrgId: "org_1",
    });
  });

  it("create fails with CONFLICT when the org already has a tenant", async () => {
    const { service, repository } = createTestService();
    repository.findByOrgId.mockResolvedValue({ id: "t1" });

    await expect(
      service.create("org_1", { name: "B", slug: "b" } as any),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(repository.insert).not.toHaveBeenCalled();
  });

  it("create maps a unique violation (slug taken) to CONFLICT", async () => {
    const { service, repository } = createTestService();
    repository.findByOrgId.mockResolvedValue(null);
    repository.insert.mockRejectedValue(uniqueViolation);

    await expect(
      service.create("org_1", { name: "B", slug: "b" } as any),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("create rethrows unexpected errors untouched", async () => {
    const { service, repository } = createTestService();
    repository.findByOrgId.mockResolvedValue(null);
    const boom = new Error("boom");
    repository.insert.mockRejectedValue(boom);

    await expect(
      service.create("org_1", { name: "B", slug: "b" } as any),
    ).rejects.toBe(boom);
  });

  it("update scopes by org and returns the row", async () => {
    const { service, repository } = createTestService();
    repository.update.mockResolvedValue({ id: "t1", name: "N" });

    expect(await service.update("org_1", { name: "N" })).toEqual({
      id: "t1",
      name: "N",
    });
    expect(repository.update).toHaveBeenCalledWith("org_1", { name: "N" });
  });

  it("update fails with PRECONDITION_FAILED when there is no tenant", async () => {
    const { service, repository } = createTestService();
    repository.update.mockResolvedValue(null);

    await expect(service.update("org_1", { name: "N" })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
  });

  it("resolveTenantId returns the id or throws PRECONDITION_FAILED", async () => {
    const { service, repository } = createTestService();
    repository.findByOrgId.mockResolvedValueOnce({ id: "t1" });
    repository.findByOrgId.mockResolvedValueOnce(null);

    expect(await service.resolveTenantId("org_1")).toBe("t1");
    const err = await service.resolveTenantId("org_2").catch((e) => e);
    expect(err).toBeInstanceOf(TRPCError);
    expect(err).toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "La barbería todavía no está configurada",
    });
  });
});
