import { beforeEach, describe, expect, it, vi } from "vitest";

import { createServiceService } from "../service.service";

const createTestService = () => {
  const repository = {
    list: vi.fn(),
    findById: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    upsertOffering: vi.fn(),
    removeOffering: vi.fn(),
    listOfferingsByService: vi.fn(),
    listOfferingsByProfessional: vi.fn(),
  };
  const tenantPort = { resolveTenantId: vi.fn() };
  const professionalPort = { findById: vi.fn() };
  tenantPort.resolveTenantId.mockResolvedValue("t1");
  const service = createServiceService({
    repository: repository,
    tenantPort,
    professionalPort,
  });
  return { service, repository, tenantPort, professionalPort };
};

describe("service service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("list is scoped to the resolved tenant", async () => {
    const { service, repository } = createTestService();
    repository.list.mockResolvedValue([{ id: "s1" }]);

    expect(await service.list("org_1")).toEqual([{ id: "s1" }]);
    expect(repository.list).toHaveBeenCalledWith("t1");
  });

  it("fails with PRECONDITION_FAILED when the tenant is missing", async () => {
    const { service, repository, tenantPort } = createTestService();
    tenantPort.resolveTenantId.mockRejectedValue({
      code: "PRECONDITION_FAILED",
    });

    await expect(
      service.create("org_1", { name: "Corte" }),
    ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(repository.insert).not.toHaveBeenCalled();
  });

  it("create inserts under the tenant", async () => {
    const { service, repository } = createTestService();
    repository.insert.mockResolvedValue({ id: "s1" });

    await service.create("org_1", { name: "Corte" });

    expect(repository.insert).toHaveBeenCalledWith("t1", { name: "Corte" });
  });

  it("update and setActive on another tenant's service are NOT_FOUND", async () => {
    const { service, repository } = createTestService();
    repository.update.mockResolvedValue(null);

    await expect(
      service.update("org_1", "s-other", { name: "N" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      service.setActive("org_1", "s-other", false),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(repository.update).toHaveBeenCalledWith("t1", "s-other", {
      isActive: false,
    });
  });

  it("setOffering upserts when both ids belong to the tenant", async () => {
    const { service, repository, professionalPort } = createTestService();
    professionalPort.findById.mockResolvedValue({ id: "p1" });
    repository.findById.mockResolvedValue({ id: "s1" });
    repository.upsertOffering.mockResolvedValue({ id: "o1" });

    await service.setOffering("org_1", {
      professionalId: "p1",
      serviceId: "s1",
      durationMin: 30,
      price: 5000,
    });

    expect(professionalPort.findById).toHaveBeenCalledWith("t1", "p1");
    expect(repository.findById).toHaveBeenCalledWith("t1", "s1");
    expect(repository.upsertOffering).toHaveBeenCalledWith("t1", {
      professionalId: "p1",
      serviceId: "s1",
      durationMin: 30,
      price: 5000,
    });
  });

  it("setOffering with a professional from another tenant is NOT_FOUND", async () => {
    const { service, repository, professionalPort } = createTestService();
    professionalPort.findById.mockResolvedValue(null);
    repository.findById.mockResolvedValue({ id: "s1" });

    await expect(
      service.setOffering("org_1", {
        professionalId: "p-other",
        serviceId: "s1",
        durationMin: 30,
        price: 1,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(repository.upsertOffering).not.toHaveBeenCalled();
  });

  it("setOffering with a service from another tenant is NOT_FOUND", async () => {
    const { service, repository, professionalPort } = createTestService();
    professionalPort.findById.mockResolvedValue({ id: "p1" });
    repository.findById.mockResolvedValue(null);

    await expect(
      service.setOffering("org_1", {
        professionalId: "p1",
        serviceId: "s-other",
        durationMin: 30,
        price: 1,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(repository.upsertOffering).not.toHaveBeenCalled();
  });

  it("removeOffering is tenant scoped and NOT_FOUND when nothing was removed", async () => {
    const { service, repository } = createTestService();
    repository.removeOffering.mockResolvedValueOnce(true);
    repository.removeOffering.mockResolvedValueOnce(false);

    await service.removeOffering("org_1", {
      professionalId: "p1",
      serviceId: "s1",
    });
    expect(repository.removeOffering).toHaveBeenCalledWith("t1", "p1", "s1");
    await expect(
      service.removeOffering("org_1", {
        professionalId: "p9",
        serviceId: "s1",
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("listOfferings filters by service or by professional within the tenant", async () => {
    const { service, repository } = createTestService();
    repository.listOfferingsByService.mockResolvedValue([{ id: "o1" }]);
    repository.listOfferingsByProfessional.mockResolvedValue([{ id: "o2" }]);

    expect(await service.listOfferings("org_1", { serviceId: "s1" })).toEqual([
      { id: "o1" },
    ]);
    expect(
      await service.listOfferings("org_1", { professionalId: "p1" }),
    ).toEqual([{ id: "o2" }]);
    expect(repository.listOfferingsByService).toHaveBeenCalledWith("t1", "s1");
    expect(repository.listOfferingsByProfessional).toHaveBeenCalledWith(
      "t1",
      "p1",
    );
  });
});
