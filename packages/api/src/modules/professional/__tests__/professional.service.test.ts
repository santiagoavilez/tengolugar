import { beforeEach, describe, expect, it, vi } from "vitest";

import { createProfessionalService } from "../professional.service";

const createTestService = () => {
  const repository = {
    list: vi.fn(),
    findById: vi.fn(),
    findByClerkUserId: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
  };
  const tenantPort = { resolveTenantId: vi.fn() };
  const membershipPort = { isMember: vi.fn() };
  tenantPort.resolveTenantId.mockResolvedValue("t1");
  const service = createProfessionalService({
    repository: repository,
    tenantPort,
    membershipPort,
  });
  return { service, repository, tenantPort, membershipPort };
};

const uniqueViolation = Object.assign(new Error("dup"), { code: "23505" });

describe("professional service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("list is scoped to the resolved tenant", async () => {
    const { service, repository, tenantPort } = createTestService();
    repository.list.mockResolvedValue([{ id: "p1", isActive: false }]);

    expect(await service.list("org_1")).toEqual([
      { id: "p1", isActive: false },
    ]);
    expect(tenantPort.resolveTenantId).toHaveBeenCalledWith("org_1");
    expect(repository.list).toHaveBeenCalledWith("t1");
  });

  it("propagates PRECONDITION_FAILED when the tenant is missing", async () => {
    const { service, repository, tenantPort } = createTestService();
    tenantPort.resolveTenantId.mockRejectedValue({
      code: "PRECONDITION_FAILED",
    });

    await expect(service.list("org_1")).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    expect(repository.list).not.toHaveBeenCalled();
  });

  it("create without clerkUserId skips the membership check", async () => {
    const { service, repository, membershipPort } = createTestService();
    repository.insert.mockResolvedValue({ id: "p1" });

    await service.create("org_1", { slug: "juan", name: "Juan" });

    expect(membershipPort.isMember).not.toHaveBeenCalled();
    expect(repository.insert).toHaveBeenCalledWith("t1", {
      slug: "juan",
      name: "Juan",
    });
  });

  it("create verifies org membership when clerkUserId is given", async () => {
    const { service, repository, membershipPort } = createTestService();
    membershipPort.isMember.mockResolvedValue(true);
    repository.insert.mockResolvedValue({ id: "p1" });

    await service.create("org_1", {
      slug: "juan",
      name: "Juan",
      clerkUserId: "user_9",
    });

    expect(membershipPort.isMember).toHaveBeenCalledWith("org_1", "user_9");
    expect(repository.insert).toHaveBeenCalled();
  });

  it("create rejects a clerkUserId that is not an org member", async () => {
    const { service, repository, membershipPort } = createTestService();
    membershipPort.isMember.mockResolvedValue(false);

    await expect(
      service.create("org_1", {
        slug: "juan",
        name: "Juan",
        clerkUserId: "user_9",
      } as any),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(repository.insert).not.toHaveBeenCalled();
  });

  it("create maps a unique violation (slug or clerkUserId) to CONFLICT", async () => {
    const { service, repository } = createTestService();
    repository.insert.mockRejectedValue(uniqueViolation);

    await expect(
      service.create("org_1", { slug: "juan", name: "Juan" } as any),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("update scopes by tenant and id", async () => {
    const { service, repository } = createTestService();
    repository.update.mockResolvedValue({ id: "p1", name: "N" });

    await service.update("org_1", "p1", { name: "N" });

    expect(repository.update).toHaveBeenCalledWith("t1", "p1", { name: "N" });
  });

  it("update of another tenant's professional is NOT_FOUND", async () => {
    const { service, repository } = createTestService();
    repository.update.mockResolvedValue(null);

    await expect(
      service.update("org_1", "p-other", { name: "N" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("update verifies membership when changing clerkUserId", async () => {
    const { service, repository, membershipPort } = createTestService();
    membershipPort.isMember.mockResolvedValue(false);

    await expect(
      service.update("org_1", "p1", { clerkUserId: "user_9" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(repository.update).not.toHaveBeenCalled();
  });

  it("update maps a unique violation to CONFLICT", async () => {
    const { service, repository } = createTestService();
    repository.update.mockRejectedValue(uniqueViolation);

    await expect(
      service.update("org_1", "p1", { slug: "taken" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("setActive is a soft delete scoped by tenant", async () => {
    const { service, repository } = createTestService();
    repository.update.mockResolvedValue({ id: "p1", isActive: false });

    await service.setActive("org_1", "p1", false);

    expect(repository.update).toHaveBeenCalledWith("t1", "p1", {
      isActive: false,
    });
  });

  it("setActive of another tenant's professional is NOT_FOUND", async () => {
    const { service, repository } = createTestService();
    repository.update.mockResolvedValue(null);

    await expect(
      service.setActive("org_1", "p-other", false),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("me returns the professional linked to the user in this tenant, or null", async () => {
    const { service, repository } = createTestService();
    repository.findByClerkUserId.mockResolvedValueOnce({ id: "p1" });
    repository.findByClerkUserId.mockResolvedValueOnce(null);

    expect(await service.me("org_1", "user_1")).toEqual({ id: "p1" });
    expect(await service.me("org_1", "user_2")).toBeNull();
    expect(repository.findByClerkUserId).toHaveBeenCalledWith("t1", "user_1");
  });
});
