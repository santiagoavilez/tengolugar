import { beforeEach, describe, expect, it, vi } from "vitest";

import { createPhotoDeletionService } from "../photo-deletion.service";

const createTestService = () => {
  const repository = { listPending: vi.fn(), clear: vi.fn() };
  const photos = { destroy: vi.fn() };
  const service = createPhotoDeletionService({ repository, photos });
  repository.clear.mockResolvedValue(undefined);
  photos.destroy.mockResolvedValue(undefined);
  return { service, repository, photos };
};

describe("photo deletion service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "error").mockReturnValue();
  });

  it("flush destroys the file, then clears it from the queue", async () => {
    const { service, repository, photos } = createTestService();

    expect(await service.flush("dev/p/u/gallery/1")).toBe(true);

    expect(photos.destroy).toHaveBeenCalledWith("dev/p/u/gallery/1");
    expect(repository.clear).toHaveBeenCalledWith("dev/p/u/gallery/1");
  });

  it("flush keeps the file queued when storage fails, and never throws", async () => {
    const { service, repository, photos } = createTestService();
    photos.destroy.mockRejectedValue(new Error("down"));

    expect(await service.flush("dev/p/u/gallery/1")).toBe(false);

    expect(repository.clear).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  it("flush never throws when clearing the queue fails (the retry finds the file gone)", async () => {
    const { service, repository } = createTestService();
    repository.clear.mockRejectedValue(new Error("db down"));

    expect(await service.flush("dev/p/u/gallery/1")).toBe(false);
  });

  it("a failed delete is recovered by the retry", async () => {
    const { service, repository, photos } = createTestService();
    photos.destroy.mockRejectedValueOnce(new Error("down"));
    expect(await service.flush("dev/p/u/gallery/1")).toBe(false);

    repository.listPending.mockResolvedValue([
      { publicId: "dev/p/u/gallery/1" },
    ]);
    expect(await service.retryPending()).toEqual({
      deleted: 1,
      stopped: false,
    });
    expect(repository.clear).toHaveBeenCalledWith("dev/p/u/gallery/1");
  });

  it("retry takes a bounded batch and stops at the first failure (storage down)", async () => {
    const { service, repository, photos } = createTestService();
    repository.listPending.mockResolvedValue([
      { publicId: "a" },
      { publicId: "b" },
      { publicId: "c" },
    ]);
    photos.destroy
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("down"));

    expect(await service.retryPending()).toEqual({ deleted: 1, stopped: true });

    expect(repository.listPending).toHaveBeenCalledWith(20);
    expect(photos.destroy).toHaveBeenCalledTimes(2);
  });
});
