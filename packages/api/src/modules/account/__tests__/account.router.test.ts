import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  callerAs,
  professionalContext,
} from "../../../testing/professional-caller";
import { createAccountRouter } from "../account.router";

const mockService = vi.hoisted(() => ({
  me: vi.fn(),
  onboard: vi.fn(),
  checkSlug: vi.fn(),
  signPhotoUpload: vi.fn(),
  updateProfile: vi.fn(),
  updateSettings: vi.fn(),
  updateDeposit: vi.fn(),
  editProfile: vi.fn(),
  phoneCodeRequired: vi.fn(),
  requestPhoneCode: vi.fn(),
  verifyPhoneCode: vi.fn(),
  updatePhoto: vi.fn(),
}));
const mockRepo = vi.hoisted(() => ({ findContextByClerkUserId: vi.fn() }));

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../account.repository", () => ({
  createAccountRepository: vi.fn(() => mockRepo),
}));
vi.mock("../account.service", () => ({
  createAccountService: vi.fn(() => mockService),
}));

const as = callerAs("account", createAccountRouter());

describe("account router", () => {
  it("strips WhatsApp from the legacy update procedure so it cannot bypass verification", async () => {
    await as("user_1").updateProfile({ whatsapp: "5491112345678" } as any);
    expect(mockService.updateProfile).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      {},
    );
  });
  beforeEach(() => {
    vi.clearAllMocks();
    mockRepo.findContextByClerkUserId.mockResolvedValue(professionalContext);
  });

  it("me and onboard delegate with the Clerk user id", async () => {
    mockService.me.mockResolvedValue(null);

    await as("user_1").me();
    await as("user_1").onboard({
      name: "Juan",
      slug: "juan",
      whatsapp: "2984 123456",
      locationAddress: "Roca 123",
      city: "General Roca",
      province: "Río Negro",
      photoPublicId: "dev/professionals/user_1/abc",
    });

    expect(mockService.me).toHaveBeenCalledWith("user_1");
    expect(mockService.onboard).toHaveBeenCalledWith(
      "user_1",
      expect.objectContaining({ slug: "juan", whatsapp: "5492984123456" }),
    );
  });

  it("updateProfile and updateSettings use the ids from context, never from input", async () => {
    await as("user_1").updateProfile({
      name: "N",
      accountId: "evil",
      professionalId: "evil",
    } as any);
    await as("user_1").updateSettings({
      slotStepMin: 15,
      accountId: "evil",
    } as any);

    expect(mockService.updateProfile).toHaveBeenCalledWith("acc_1", "pro_1", {
      name: "N",
    });
    expect(mockService.updateSettings).toHaveBeenCalledWith("acc_1", {
      slotStepMin: 15,
    });
  });

  it("updateSettings cannot extend or reactivate the barber's own access", async () => {
    await as("user_1").updateSettings({
      slotStepMin: 15,
      accessStatus: "active",
      accessUntil: new Date("2999-01-01T00:00:00Z"),
    } as any);

    expect(mockService.updateSettings).toHaveBeenCalledWith("acc_1", {
      slotStepMin: 15,
    });
  });

  it("rejects a deposit hold of 45 minutes at the settings boundary", async () => {
    await expect(
      as("user_1").updateSettings({ holdMinutes: 45 }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.updateSettings).not.toHaveBeenCalled();
  });

  it("editProfile and updatePhoto use the ids from context, never from input", async () => {
    await as("user_1").editProfile({
      name: "Juan",
      whatsapp: "2984 123456",
      locationAddress: "Roca 123",
      city: "General Roca",
      province: "Río Negro",
      slug: "evil",
      accountId: "evil",
    } as any);
    await as("user_1").updatePhoto({
      photoPublicId: "dev/professionals/user_1/new",
      professionalId: "evil",
    } as any);

    // The slug is not editable: it never reaches the service.
    expect(mockService.editProfile).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      {
        name: "Juan",
        whatsapp: "5492984123456",
        locationAddress: "Roca 123",
        city: "General Roca",
        province: "Río Negro",
      },
      "user_1",
    );
    expect(mockService.updatePhoto).toHaveBeenCalledWith(
      "user_1",
      "acc_1",
      "pro_1",
      "dev/professionals/user_1/new",
    );
  });

  it("checkSlug delegates the slug and returns the verdict", async () => {
    mockService.checkSlug.mockResolvedValue({ available: true });

    expect(await as("user_1").checkSlug({ slug: "ciro" })).toEqual({
      available: true,
    });
    expect(mockService.checkSlug).toHaveBeenCalledWith("ciro");
  });

  it("editProfile passes the normalized profile to the tenant", async () => {
    const details = {
      name: "Juan",
      whatsapp: "2984 123456",
      locationAddress: "Roca 123",
      city: "General Roca",
      province: "Río Negro",
    };
    mockService.editProfile.mockResolvedValue({ saved: true });

    expect(await as("user_1").editProfile(details)).toEqual({ saved: true });

    expect(mockService.editProfile).toHaveBeenCalledExactlyOnceWith(
      "acc_1",
      "pro_1",
      { ...details, whatsapp: "5492984123456" },
      "user_1",
    );
  });

  it("updateDeposit saves the validated settings for the context's ids only", async () => {
    await as("user_1").updateDeposit({
      depositMode: "transfer",
      depositAmount: 5000,
      transferAlias: "  ana.unas  ",
      holdMinutes: 30,
      savedMode: "off",
      accountId: "evil",
      professionalId: "evil",
    } as any);

    expect(mockService.updateDeposit).toHaveBeenCalledExactlyOnceWith(
      "acc_1",
      "pro_1",
      {
        depositMode: "transfer",
        depositAmount: 5000,
        transferAlias: "ana.unas",
        holdMinutes: 30,
        savedMode: "off",
      },
      "pro",
    );
  });

  it("updateDeposit refuses a save that does not say which mode the form loaded", async () => {
    await expect(
      as("user_1").updateDeposit({
        depositMode: "off",
        depositAmount: null,
        transferAlias: null,
        holdMinutes: 30,
      } as any),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.updateDeposit).not.toHaveBeenCalled();
  });

  it("updateDeposit refuses to turn deposits on without an amount and an alias", async () => {
    await expect(
      as("user_1").updateDeposit({
        depositMode: "transfer",
        depositAmount: null,
        transferAlias: null,
        holdMinutes: 30,
        savedMode: "off",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.updateDeposit).not.toHaveBeenCalled();
  });

  it("checkSlug lets a malformed slug reach the service (it answers invalid)", async () => {
    mockService.checkSlug.mockResolvedValue({
      available: false,
      reason: "invalid",
    });

    await as("user_1").checkSlug({ slug: "Ciro Perez!" });

    expect(mockService.checkSlug).toHaveBeenCalledWith("Ciro Perez!");
  });

  it("signPhotoUpload signs for the caller, never for an id from input", async () => {
    mockService.signPhotoUpload.mockReturnValue({ publicId: "p" });

    await as("user_1").signPhotoUpload({ clerkUserId: "evil" });

    expect(mockService.signPhotoUpload).toHaveBeenCalledWith("user_1");
  });

  it("rejects unauthenticated callers", async () => {
    await expect(as(null).me()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(as(null).signPhotoUpload()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(as(null).checkSlug({ slug: "a" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    await expect(as(null).updateProfile({})).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(mockService.me).not.toHaveBeenCalled();
  });

  it("updates fail with PRECONDITION_FAILED before onboarding", async () => {
    mockRepo.findContextByClerkUserId.mockResolvedValue(null);

    await expect(as("user_1").updateSettings({})).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    expect(mockService.updateSettings).not.toHaveBeenCalled();
  });

  describe("the demo barber", () => {
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it("cannot upload a photo nor edit the profile or the settings", async () => {
      vi.stubEnv("DEMO_CLERK_USER_ID", "user_demo");
      const demo = as("user_demo");

      for (const call of [
        () => demo.signPhotoUpload(),
        () => demo.updatePhoto({ photoPublicId: "dev/professionals/x/y" }),
        () => demo.updateProfile({ name: "Otro" }),
        () => demo.updateSettings({ slotStepMin: 15 }),
        () =>
          demo.updateDeposit({
            depositMode: "off",
            depositAmount: null,
            transferAlias: null,
            holdMinutes: 30,
          }),
        () =>
          demo.editProfile({
            name: "Otro",
            whatsapp: "2984 123456",
            bio: null,
            locationName: null,
            locationAddress: "Roca 1",
            city: "General Roca",
            province: "Río Negro",
          }),
      ])
        await expect(call()).rejects.toMatchObject({
          code: "FORBIDDEN",
          message: "Esto no se puede cambiar en la demo",
        });
      for (const fn of [
        mockService.signPhotoUpload,
        mockService.updatePhoto,
        mockService.updateProfile,
        mockService.updateSettings,
        mockService.updateDeposit,
        mockService.editProfile,
      ])
        expect(fn).not.toHaveBeenCalled();
    });

    it("blocks nobody while the demo is off", async () => {
      vi.stubEnv("DEMO_CLERK_USER_ID", "");

      await as("user_demo").updateSettings({ slotStepMin: 15 });

      expect(mockService.updateSettings).toHaveBeenCalled();
    });
  });
});
