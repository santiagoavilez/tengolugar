import { describe, expect, it, vi } from "vitest";

import { createAccountService } from "../account.service";

const input = {
  name: "Juan",
  slug: "juan",
  whatsapp: "5492984123456",
  locationAddress: "Roca 123",
  city: "Roca",
  province: "Río Negro" as const,
  photoPublicId: "user_1/photo",
};
const setup = (requirePhoneCode = true, demo = false) => {
  const repository = {
    onboard: vi.fn().mockResolvedValue({ account: {}, professional: {} }),
    findContextByClerkUserId: vi.fn(),
    isTrialPhoneClaimed: vi.fn(),
    editProfile: vi.fn().mockResolvedValue({ account: {}, professional: {} }),
  };
  const phoneVerification = {
    isVerified: vi.fn().mockResolvedValue(false),
    requestCode: vi.fn(),
    verifyCode: vi.fn(),
  };
  const service = createAccountService({
    repository: repository as any,
    photos: { prefixFor: (id: string) => `${id}/` } as any,
    deletions: {} as any,
    requirePhoneCode,
    phoneVerification,
    isDemoUser: () => demo,
  });
  return { service, repository, phoneVerification };
};
describe("signup phone gate", () => {
  it("returns the verified proof with the trial availability and never sends a demo code", async () => {
    const { service, repository, phoneVerification } = setup();
    const proof = { proofToken: "token", expiresAt: new Date() };
    phoneVerification.verifyCode.mockResolvedValue(proof);
    repository.isTrialPhoneClaimed.mockResolvedValue(true);
    expect(
      await service.verifyPhoneCode("user_a", input.whatsapp, "123456"),
    ).toEqual({ ...proof, trialAvailable: false });
    expect(phoneVerification.verifyCode).toHaveBeenCalledWith(
      "user_a",
      input.whatsapp,
      "123456",
    );
    expect(repository.isTrialPhoneClaimed).toHaveBeenCalledWith(input.whatsapp);
    const demo = setup(true, true);
    await demo.service.requestPhoneCode("demo", input.whatsapp);
    expect(demo.phoneVerification.requestCode).not.toHaveBeenCalled();
  });
  it("sends no WhatsApp code while the flag is off", async () => {
    const { service, phoneVerification } = setup(false);
    await expect(
      service.requestPhoneCode("user_a", input.whatsapp),
    ).resolves.toBeUndefined();
    expect(phoneVerification.requestCode).not.toHaveBeenCalled();
  });
  it.each([undefined, "invalid-proof-token-123"])(
    "rejects absent/invalid proof %s before account insertion",
    async (phoneProofToken) => {
      const { service, repository } = setup();
      await expect(
        service.onboard("user_1", { ...input, phoneProofToken }),
      ).rejects.toMatchObject({
        code: "PRECONDITION_FAILED",
        message: "Verificá tu WhatsApp con un código antes de crear tu cuenta.",
      });
      expect(repository.onboard).not.toHaveBeenCalled();
    },
  );
  it("accepts proof bound to the current user and number", async () => {
    const { service, repository, phoneVerification } = setup();
    phoneVerification.isVerified.mockResolvedValue(true);
    expect(
      await service.onboard("user_1", { ...input, phoneProofToken: "token" }),
    ).toEqual({ account: {}, professional: {} });
    expect(phoneVerification.isVerified).toHaveBeenCalledWith(
      "user_1",
      input.whatsapp,
      "token",
    );
    expect(repository.onboard).toHaveBeenCalledOnce();
  });
  it.each([
    [false, false],
    [true, true],
  ])(
    "flag=%s demo=%s permits the previous proof-free behavior",
    async (flag, demo) => {
      const { service, repository, phoneVerification } = setup(flag, demo);
      await service.onboard("user_1", input);
      expect(repository.onboard).toHaveBeenCalledOnce();
      expect(phoneVerification.isVerified).not.toHaveBeenCalled();
    },
  );
  it("keeps unchanged WhatsApp editable without proof", async () => {
    const { service, repository, phoneVerification } = setup();
    repository.findContextByClerkUserId.mockResolvedValue({
      account: { id: "a" },
      professional: { id: "p", whatsapp: input.whatsapp },
    });
    await service.editProfile("a", "p", input, "user_1");
    expect(repository.editProfile).toHaveBeenCalledOnce();
    expect(phoneVerification.isVerified).not.toHaveBeenCalled();
  });
  it("requires proof of the new WhatsApp before editing", async () => {
    const { service, repository } = setup();
    repository.findContextByClerkUserId.mockResolvedValue({
      account: { id: "a" },
      professional: { id: "p", whatsapp: "5491112345678" },
    });
    await expect(
      service.editProfile("a", "p", input, "user_1"),
    ).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
      message: "Verificá tu nuevo WhatsApp con un código antes de guardarlo.",
    });
    expect(repository.editProfile).not.toHaveBeenCalled();
  });
  it.each([
    ["a proven number", true, false, true],
    ["the flag off", false, false, false],
    ["the demo user", true, true, false],
  ])(
    "claims the number at onboarding only for %s",
    async (_case, flag, demo, claims) => {
      const { service, repository, phoneVerification } = setup(flag, demo);
      phoneVerification.isVerified.mockResolvedValue(true);
      await service.onboard("user_1", { ...input, phoneProofToken: "token" });
      expect(repository.onboard).toHaveBeenCalledWith(
        "user_1",
        expect.objectContaining({ whatsapp: input.whatsapp }),
        claims,
      );
    },
  );
  it.each([
    ["a proven new number", true, "5491112345678", true],
    ["an unchanged number", true, input.whatsapp, false],
    ["the flag off", false, "5491112345678", false],
  ])(
    "claims the number on edit only for %s",
    async (_case, flag, stored, claims) => {
      const { service, repository, phoneVerification } = setup(flag);
      phoneVerification.isVerified.mockResolvedValue(true);
      repository.findContextByClerkUserId.mockResolvedValue({
        account: { id: "a" },
        professional: { id: "p", whatsapp: stored },
      });
      await service.editProfile(
        "a",
        "p",
        { ...input, phoneProofToken: "token" },
        "user_1",
      );
      expect(repository.editProfile).toHaveBeenCalledWith(
        "a",
        "p",
        expect.objectContaining({ whatsapp: input.whatsapp }),
        claims,
      );
    },
  );
});
