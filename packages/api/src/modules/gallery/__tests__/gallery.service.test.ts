import { beforeEach, describe, expect, it, vi } from "vitest";

import { createGalleryService } from "../gallery.service";

const PREFIX = "dev/professionals/user_1/";
const MINE = `${PREFIX}gallery/abc`;

const createTestService = () => {
  const repository = {
    list: vi.fn(),
    count: vi.fn(),
    insert: vi.fn(),
    remove: vi.fn(),
  };
  const photos = {
    prefixFor: vi.fn(() => PREFIX),
    sign: vi.fn(),
    destroy: vi.fn(),
  };
  const deletions = { flush: vi.fn() };
  const service = createGalleryService({ repository, photos, deletions });
  repository.count.mockResolvedValue(0);
  repository.insert.mockResolvedValue({ id: "ph_1", publicId: MINE });
  deletions.flush.mockResolvedValue(true);
  return { service, repository, photos, deletions };
};

describe("gallery service", () => {
  beforeEach(() => vi.resetAllMocks());

  it("lists the barber's photos", async () => {
    const { service, repository } = createTestService();
    repository.list.mockResolvedValue([{ id: "ph_1", publicId: MINE }]);
    expect(await service.list("acc_1", "pro_1")).toEqual([
      { id: "ph_1", publicId: MINE },
    ]);
    expect(repository.list).toHaveBeenCalledWith("acc_1", "pro_1");
  });

  it("signs uploads into the user's gallery folder", () => {
    const { service, photos } = createTestService();
    service.signUpload("user_1");
    expect(photos.sign).toHaveBeenCalledWith("user_1", "gallery");
  });

  it("adds a photo from the user's own gallery folder", async () => {
    const { service, repository } = createTestService();
    expect(await service.add("user_1", "acc_1", "pro_1", MINE, "pro")).toEqual({
      id: "ph_1",
      publicId: MINE,
    });
    expect(repository.insert).toHaveBeenCalledWith("acc_1", "pro_1", MINE);
  });

  it("refuses a photo outside the user's gallery folder", async () => {
    const { service, repository } = createTestService();
    for (const publicId of [
      "dev/professionals/user_2/gallery/abc",
      `${PREFIX}avatar/abc`,
      `${PREFIX}gallery/../../user_2/gallery/abc`, // path traversal
      `${PREFIX}gallery/./abc`, // dot segment
      `${PREFIX}gallery//abc`, // empty segment
      `${PREFIX}gallery/%2e%2e/abc`, // encoded traversal
    ])
      await expect(
        service.add("user_1", "acc_1", "pro_1", publicId, "pro"),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "La foto no es válida, subila de nuevo",
      });
    expect(repository.insert).not.toHaveBeenCalled();
  });

  it("refuses the same photo twice (a retried add)", async () => {
    const { service, repository } = createTestService();
    repository.insert.mockRejectedValue(
      Object.assign(new Error("duplicate"), {
        code: "23505",
        constraint: "professional_photo_public_id_key",
      }),
    );
    await expect(
      service.add("user_1", "acc_1", "pro_1", MINE, "pro"),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Esa foto ya está en tu galería",
    });
  });

  it.each([
    ["free", 3],
    ["basico", 6],
    ["pro", 12],
  ] as const)("refuses a photo past the %s plan's %i", async (plan, max) => {
    const { service, repository } = createTestService();
    repository.count.mockResolvedValue(max);
    await expect(
      service.add("user_1", "acc_1", "pro_1", MINE, plan),
    ).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: `Llegaste al máximo de ${max} fotos de tu plan. Borrá una para subir otra.`,
    });
    expect(repository.insert).not.toHaveBeenCalled();

    repository.count.mockResolvedValue(max - 1);
    await service.add("user_1", "acc_1", "pro_1", MINE, plan);
    expect(repository.insert).toHaveBeenCalled();
  });

  it("removes the row, queueing its file in the user's folder, then deletes it", async () => {
    const { service, repository, deletions } = createTestService();
    repository.remove.mockResolvedValue({
      id: "ph_1",
      publicId: MINE,
      queued: true,
    });
    expect(await service.remove("user_1", "acc_1", "pro_1", "ph_1")).toEqual({
      id: "ph_1",
    });
    expect(repository.remove).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "ph_1",
      PREFIX,
    );
    expect(deletions.flush).toHaveBeenCalledWith(MINE);
  });

  it("succeeds when storage fails: the file stays queued for the cron", async () => {
    const { service, repository, deletions } = createTestService();
    repository.remove.mockResolvedValue({
      id: "ph_1",
      publicId: MINE,
      queued: true,
    });
    deletions.flush.mockResolvedValue(false);
    await expect(
      service.remove("user_1", "acc_1", "pro_1", "ph_1"),
    ).resolves.toEqual({ id: "ph_1" });
  });

  it("deletes no file the repository did not queue (outside the user's folder)", async () => {
    const { service, repository, deletions } = createTestService();
    repository.remove.mockResolvedValue({
      id: "ph_2",
      publicId: "seed/x",
      queued: false,
    });
    await service.remove("user_1", "acc_1", "pro_1", "ph_2");
    expect(deletions.flush).not.toHaveBeenCalled();
  });

  it("is NOT_FOUND for another barber's or a missing photo", async () => {
    const { service, repository, deletions } = createTestService();
    repository.remove.mockResolvedValue(null);
    await expect(
      service.remove("user_1", "acc_1", "pro_1", "ph_9"),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      message: "No encontramos esa foto",
    });
    expect(deletions.flush).not.toHaveBeenCalled();
  });
});
