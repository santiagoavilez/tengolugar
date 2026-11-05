import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAccountService } from "../account.service";

const createTestService = () => {
  const repository = {
    findContextByClerkUserId: vi.fn(),
    onboard: vi.fn(),
    updateProfessional: vi.fn(),
    updateAccount: vi.fn(),
    isSlugTaken: vi.fn(),
  };
  const photos = {
    prefixFor: vi.fn((id: string) => `dev/professionals/${id}/`),
    sign: vi.fn(),
  };
  const service = createAccountService({ repository, photos });
  return { service, repository, photos };
};

const pgError = (constraint: string) =>
  Object.assign(new Error("duplicate"), { code: "23505", constraint });

const input = {
  name: "Juan",
  slug: "juan",
  whatsapp: "5492984123456",
  locationAddress: "Roca 123",
  photoPublicId: "dev/professionals/user_1/abc",
};

describe("account service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("me returns the account and professional, or null before onboarding", async () => {
    const { service, repository } = createTestService();
    const ctx = { account: { id: "a" }, professional: { id: "p" } };
    repository.findContextByClerkUserId.mockResolvedValueOnce(ctx);
    repository.findContextByClerkUserId.mockResolvedValueOnce(null);

    expect(await service.me("user_1")).toEqual(ctx);
    expect(await service.me("user_1")).toBeNull();
    expect(repository.findContextByClerkUserId).toHaveBeenCalledWith("user_1");
  });

  it("onboard creates the account and professional for the Clerk user", async () => {
    const { service, repository } = createTestService();
    repository.onboard.mockResolvedValue({ account: {}, professional: {} });

    await service.onboard("user_1", input);

    expect(repository.onboard).toHaveBeenCalledWith("user_1", input);
  });

  it.each(["agenda", "sign-in", "api"])(
    "onboard rejects the reserved slug %s without touching the database",
    async (slug) => {
      const { service, repository } = createTestService();

      await expect(
        service.onboard("user_1", { ...input, slug }),
      ).rejects.toMatchObject({
        code: "BAD_REQUEST",
        message: "Ese link no está disponible",
      });
      expect(repository.onboard).not.toHaveBeenCalled();
    },
  );

  it("onboard rejects a photo outside the caller's folder", async () => {
    const { service, repository } = createTestService();

    for (const photoPublicId of [
      "dev/professionals/user_2/abc",
      "dev/professionals/user_1", // no trailing id
      "dev/professionals/user_10/abc", // prefix of another user id
      "prod/professionals/user_1/abc",
    ]) {
      await expect(
        service.onboard("user_1", { ...input, photoPublicId }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }
    expect(repository.onboard).not.toHaveBeenCalled();
  });

  it("onboard maps a taken slug to CONFLICT", async () => {
    const { service, repository } = createTestService();
    repository.onboard.mockRejectedValue(pgError("professional_slug_unique"));

    await expect(service.onboard("user_1", input)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Ese link ya está en uso, elegí otro",
    });
  });

  it("onboard maps a second onboarding to CONFLICT", async () => {
    const { service, repository } = createTestService();
    repository.onboard.mockRejectedValue(
      Object.assign(new Error("wrapped"), {
        cause: pgError("account_individual_owner_unique"),
      }),
    );

    await expect(service.onboard("user_1", input)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Ya creaste tu cuenta",
    });
  });

  it("onboard rethrows unexpected errors", async () => {
    const { service, repository } = createTestService();
    repository.onboard.mockRejectedValue(new Error("boom"));

    await expect(service.onboard("user_1", input)).rejects.toThrow("boom");
  });

  it("updateProfile and updateSettings scope by the ids from context", async () => {
    const { service, repository } = createTestService();
    repository.updateProfessional.mockResolvedValue({ id: "p" });
    repository.updateAccount.mockResolvedValue({ id: "a" });

    await service.updateProfile("a", "p", { name: "N" });
    await service.updateSettings("a", { slotStepMin: 15 });

    expect(repository.updateProfessional).toHaveBeenCalledWith("a", "p", {
      name: "N",
    });
    expect(repository.updateAccount).toHaveBeenCalledWith("a", {
      slotStepMin: 15,
    });
  });

  it("update throws NOT_FOUND when the row no longer exists", async () => {
    const { service, repository } = createTestService();
    repository.updateProfessional.mockResolvedValue(null);
    repository.updateAccount.mockResolvedValue(null);

    await expect(service.updateProfile("a", "p", {})).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(service.updateSettings("a", {})).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  describe("checkSlug", () => {
    it("is available when the format is valid, not reserved and not taken", async () => {
      const { service, repository } = createTestService();
      repository.isSlugTaken.mockResolvedValue(false);

      expect(await service.checkSlug("ciro")).toEqual({ available: true });
      expect(repository.isSlugTaken).toHaveBeenCalledWith("ciro");
    });

    it("reports taken from the repository", async () => {
      const { service, repository } = createTestService();
      repository.isSlugTaken.mockResolvedValue(true);

      expect(await service.checkSlug("ciro")).toEqual({
        available: false,
        reason: "taken",
      });
    });

    it.each([
      ["Ciro Perez", "invalid"],
      ["", "invalid"],
      ["a".repeat(41), "invalid"],
      ["agenda", "reserved"],
    ])("rejects %j as %s without a database query", async (slug, reason) => {
      const { service, repository } = createTestService();

      expect(await service.checkSlug(slug)).toEqual({
        available: false,
        reason,
      });
      expect(repository.isSlugTaken).not.toHaveBeenCalled();
    });
  });

  it("signPhotoUpload signs for the Clerk user's own folder", () => {
    const { service, photos } = createTestService();
    photos.sign.mockReturnValue({ publicId: "dev/professionals/user_1/x" });

    expect(service.signPhotoUpload("user_1")).toEqual({
      publicId: "dev/professionals/user_1/x",
    });
    expect(photos.sign).toHaveBeenCalledWith("user_1");
  });
});
