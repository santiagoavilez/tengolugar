import { beforeEach, describe, expect, it, vi } from "vitest";

import { createAccountService } from "../account.service";

const createTestService = () => {
  const repository = {
    findContextByClerkUserId: vi.fn(),
    onboard: vi.fn(),
    updateProfessional: vi.fn(),
    updateAccount: vi.fn(),
    isSlugTaken: vi.fn(),
    editProfile: vi.fn(),
    replacePhoto: vi.fn(),
    isTrialPhoneClaimed: vi.fn(),
    updateDeposit: vi.fn(),
  };
  const photos = {
    prefixFor: vi.fn((id: string) => `dev/professionals/${id}/`),
    sign: vi.fn(),
    destroy: vi.fn(),
  };
  const deletions = { flush: vi.fn() };
  const service = createAccountService({ repository, photos, deletions });
  return { service, repository, photos, deletions };
};

const pgError = (constraint: string) =>
  Object.assign(new Error("duplicate"), { code: "23505", constraint });

const input = {
  name: "Juan",
  slug: "juan",
  whatsapp: "5492984123456",
  locationAddress: "Roca 123",
  city: "General Roca",
  province: "Río Negro" as const,
  photoPublicId: "dev/professionals/user_1/abc",
};

describe("account service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("me tells the demo barber's session apart", async () => {
    const repository = { findContextByClerkUserId: vi.fn() };
    const service = createAccountService({
      repository: repository as any,
      photos: {} as any,
      deletions: {} as any,
      isDemoUser: (id) => id === "user_demo",
    });
    const ctx = {
      account: {
        id: "a",
        accessStatus: "active",
        accessUntil: new Date("2999-01-01T00:00:00Z"),
        plan: "basico",
      },
      professional: { id: "p" },
    };
    repository.findContextByClerkUserId.mockResolvedValue(ctx);

    expect(await service.me("user_demo")).toEqual({
      ...ctx,
      isDemo: true,
      plan: "basico",
    });
    expect(await service.me("user_1")).toEqual({
      ...ctx,
      isDemo: false,
      plan: "basico",
    });
  });

  it("me gives the plan whose limits apply: Free once the trial ended", async () => {
    const { service, repository } = createTestService();
    repository.findContextByClerkUserId.mockResolvedValue({
      account: {
        id: "a",
        accessStatus: "trial",
        accessUntil: new Date("2000-01-01T00:00:00Z"),
        plan: "pro",
      },
      professional: { id: "p" },
    });
    expect(await service.me("user_1")).toMatchObject({ plan: "free" });
  });

  it("me returns the account and professional, or null before onboarding", async () => {
    const { service, repository } = createTestService();
    const ctx = {
      account: {
        id: "a",
        accessStatus: "active",
        accessUntil: new Date("2999-01-01T00:00:00Z"),
        plan: "basico",
      },
      professional: { id: "p" },
    };
    repository.findContextByClerkUserId.mockResolvedValueOnce(ctx);
    repository.findContextByClerkUserId.mockResolvedValueOnce(null);

    expect(await service.me("user_1")).toEqual({
      ...ctx,
      isDemo: false,
      plan: "basico",
    });
    expect(await service.me("user_1")).toBeNull();
    expect(repository.findContextByClerkUserId).toHaveBeenCalledWith("user_1");
  });

  it("onboard creates the account and professional for the Clerk user", async () => {
    const { service, repository } = createTestService();
    repository.onboard.mockResolvedValue({ account: {}, professional: {} });

    await service.onboard("user_1", input);

    expect(repository.onboard).toHaveBeenCalledWith("user_1", input, false);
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
      "dev/professionals/user_1/../user_2/abc", // path traversal
      "dev/professionals/user_1/./abc", // dot segment
      "dev/professionals/user_1//abc", // empty segment
      "dev/professionals/user_1/%2e%2e/user_2/abc", // encoded traversal
      "dev/professionals/user_1/..\\user_2\\abc", // backslash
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

  it("updateDeposit refuses a save from a screen that loaded another mode", async () => {
    const { service, repository } = createTestService();
    repository.updateDeposit.mockResolvedValueOnce("mode_changed");

    await expect(
      service.updateDeposit(
        "a",
        "p",
        {
          depositMode: "off",
          depositAmount: 5000,
          transferAlias: "ana.unas",
          holdMinutes: 30,
          savedMode: "off",
        },
        "pro",
      ),
    ).rejects.toMatchObject({
      code: "CONFLICT",
      message:
        "La seña cambió en otra pestaña o dispositivo. Revisá cómo quedó y volvé a guardar.",
    });
  });

  it("updateDeposit saves through the repository and answers NOT_FOUND for a missing professional", async () => {
    const { service, repository } = createTestService();
    const settings = {
      depositMode: "transfer" as const,
      depositAmount: 5000,
      transferAlias: "ana.unas",
      holdMinutes: 30,
      savedMode: "off" as const,
    };
    repository.updateDeposit.mockResolvedValueOnce({ saved: true });
    repository.updateDeposit.mockResolvedValueOnce(null);

    expect(await service.updateDeposit("a", "p", settings, "pro")).toEqual({
      saved: true,
    });
    expect(repository.updateDeposit).toHaveBeenCalledWith("a", "p", settings);
    await expect(
      service.updateDeposit("a", "p", settings, "pro"),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("updateDeposit refuses turning deposits on outside Pro, but always lets them be turned off", async () => {
    const { service, repository } = createTestService();
    const settings = {
      depositMode: "transfer" as const,
      depositAmount: 5000,
      transferAlias: "ana.unas",
      holdMinutes: 30,
      savedMode: "off" as const,
    };
    await expect(
      service.updateDeposit("a", "p", settings, "basico"),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message:
        "La seña está incluida en el plan Pro. Escribinos por WhatsApp para cambiar de plan.",
    });
    expect(repository.updateDeposit).not.toHaveBeenCalled();

    repository.updateDeposit.mockResolvedValueOnce({ saved: true });
    await service.updateDeposit(
      "a",
      "p",
      { ...settings, depositMode: "off", savedMode: "transfer" },
      "free",
    );
    expect(repository.updateDeposit).toHaveBeenCalledTimes(1);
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

    it("keeps the demo barber's link /demo for the demo", async () => {
      const { service, repository } = createTestService();
      repository.isSlugTaken.mockResolvedValue(false);

      expect(await service.checkSlug("demo")).toEqual({
        available: false,
        reason: "reserved",
      });
      await expect(
        service.onboard("user_1", { ...input, slug: "demo" }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(repository.onboard).not.toHaveBeenCalled();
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

  describe("editProfile", () => {
    const edit = {
      name: "Juan",
      whatsapp: "5492984123456",
      locationAddress: "Roca 123",
      city: "General Roca",
      province: "Río Negro" as const,
    };

    it("saves the fields and clears the optional ones left blank", async () => {
      const { service, repository } = createTestService();
      repository.editProfile.mockResolvedValue({
        account: {},
        professional: {},
      });

      await service.editProfile("a", "p", edit);

      expect(repository.editProfile).toHaveBeenCalledWith(
        "a",
        "p",
        { ...edit, locationName: null, bio: null },
        false,
      );
    });

    it("throws NOT_FOUND when the row no longer exists", async () => {
      const { service, repository } = createTestService();
      repository.editProfile.mockResolvedValue(null);

      await expect(service.editProfile("a", "p", edit)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
    });
  });

  describe("updatePhoto", () => {
    const next = "dev/professionals/user_1/new";
    const old = "dev/professionals/user_1/old";

    it("saves the new photo with the old one queued, then deletes the old file", async () => {
      const { service, repository, deletions } = createTestService();
      repository.replacePhoto.mockResolvedValue({
        previous: old,
        queued: true,
        professional: { photoPublicId: next },
      });
      deletions.flush.mockResolvedValue(true);

      const result = await service.updatePhoto("user_1", "a", "p", next);

      expect(repository.replacePhoto).toHaveBeenCalledWith(
        "a",
        "p",
        next,
        "dev/professionals/user_1/",
      );
      expect(deletions.flush).toHaveBeenCalledWith(old);
      expect(result).toEqual({ photoPublicId: next });
    });

    it("rejects a photo outside the caller's folder without touching anything", async () => {
      const { service, repository, deletions } = createTestService();

      await expect(
        service.updatePhoto("user_1", "a", "p", "dev/professionals/user_2/x"),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(repository.replacePhoto).not.toHaveBeenCalled();
      expect(deletions.flush).not.toHaveBeenCalled();
    });

    it("keeps the previous photo when saving fails", async () => {
      const { service, repository, deletions } = createTestService();
      repository.replacePhoto.mockRejectedValue(new Error("db down"));

      await expect(
        service.updatePhoto("user_1", "a", "p", next),
      ).rejects.toThrow("db down");
      expect(deletions.flush).not.toHaveBeenCalled();
    });

    it("throws NOT_FOUND and deletes nothing when the row no longer exists", async () => {
      const { service, repository, deletions } = createTestService();
      repository.replacePhoto.mockResolvedValue(null);

      await expect(
        service.updatePhoto("user_1", "a", "p", next),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(deletions.flush).not.toHaveBeenCalled();
    });

    it("still succeeds when deleting the old file fails: it stays queued for the cron", async () => {
      const { service, repository, deletions } = createTestService();
      repository.replacePhoto.mockResolvedValue({
        previous: old,
        queued: true,
        professional: { photoPublicId: next },
      });
      deletions.flush.mockResolvedValue(false);

      await expect(
        service.updatePhoto("user_1", "a", "p", next),
      ).resolves.toEqual({ photoPublicId: next });
    });

    it("deletes nothing the repository did not queue", async () => {
      const { service, repository, deletions } = createTestService();
      repository.replacePhoto.mockResolvedValue({
        previous: "seed/shared/photo",
        queued: false,
        professional: { photoPublicId: next },
      });

      await service.updatePhoto("user_1", "a", "p", next);

      expect(deletions.flush).not.toHaveBeenCalled();
    });
  });

  it("signPhotoUpload signs into the Clerk user's avatar folder", () => {
    const { service, photos } = createTestService();
    photos.sign.mockReturnValue({ publicId: "dev/professionals/user_1/x" });

    expect(service.signPhotoUpload("user_1")).toEqual({
      publicId: "dev/professionals/user_1/x",
    });
    expect(photos.sign).toHaveBeenCalledWith("user_1", "avatar");
  });
});
