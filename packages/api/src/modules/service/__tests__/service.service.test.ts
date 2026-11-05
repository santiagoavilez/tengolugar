import { beforeEach, describe, expect, it, vi } from "vitest";

import { createServiceService } from "../service.service";

const createTestService = () => {
  const repository = {
    list: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
  };
  const service = createServiceService({ repository: repository });
  return { service, repository };
};

describe("service service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("list and create are scoped by account and professional", async () => {
    const { service, repository } = createTestService();
    repository.list.mockResolvedValue([{ id: "s1" }]);
    repository.insert.mockResolvedValue({ id: "s2" });

    expect(await service.list("a", "p")).toEqual([{ id: "s1" }]);
    await service.create("a", "p", {
      name: "Corte",
      durationMin: 30,
      price: 8000,
    });

    expect(repository.list).toHaveBeenCalledWith("a", "p");
    expect(repository.insert).toHaveBeenCalledWith("a", "p", {
      name: "Corte",
      durationMin: 30,
      price: 8000,
    });
  });

  it("update and setActive are scoped and return the row", async () => {
    const { service, repository } = createTestService();
    repository.update.mockResolvedValue({ id: "s1" });

    await service.update("a", "p", "s1", { price: 9000 });
    await service.setActive("a", "p", "s1", false);

    expect(repository.update).toHaveBeenNthCalledWith(1, "a", "p", "s1", {
      price: 9000,
    });
    expect(repository.update).toHaveBeenNthCalledWith(2, "a", "p", "s1", {
      isActive: false,
    });
  });

  it("another account's service id is NOT_FOUND", async () => {
    const { service, repository } = createTestService();
    repository.update.mockResolvedValue(null);

    await expect(service.update("a", "p", "foreign", {})).rejects.toMatchObject(
      { code: "NOT_FOUND", message: "Servicio no encontrado" },
    );
    await expect(
      service.setActive("a", "p", "foreign", true),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
