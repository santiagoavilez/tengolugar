import type { z } from "zod";
import { TRPCError } from "@trpc/server";

import type {
  EditProfileSchema,
  OnboardSchema,
  UpdateAccountSettingsSchema,
  UpdateDepositSchema,
  UpdateProfileSchema,
} from "@acme/db";
import type { Plan } from "@acme/db/access-rules";
import { normalizeArgentineWhatsapp, signupSlugProblem } from "@acme/db";
import { PLAN_LIMITS, planOf } from "@acme/db/access-rules";

import type {
  PhotoDeletionsPort,
  PhotoUploadsPort,
} from "../../lib/photo-upload";
import type { AccountRepository } from "./account.repository";
import { uniqueViolation } from "../../lib/pg-errors";
import { isUnderPrefix } from "../../lib/photo-upload";

export interface AccountServiceDeps {
  repository: AccountRepository;
  photos: PhotoUploadsPort;
  deletions: PhotoDeletionsPort;
  /** The demo barber's session (`/probar`); the panel says so. */
  isDemoUser?: (clerkUserId: string) => boolean;
  requirePhoneCode?: boolean;
  now?: () => Date;
  phoneVerification?: {
    isVerified(userId: string, phone: string, token?: string): Promise<boolean>;
    requestCode(userId: string, phone: string): Promise<unknown>;
    verifyCode(
      userId: string,
      phone: string,
      code: string,
    ): Promise<{ proofToken: string; expiresAt: Date }>;
  };
}

const CONFLICT_BY_CONSTRAINT: Record<string, string> = {
  professional_slug_unique: "Ese link ya está en uso, elegí otro",
  account_individual_owner_unique: "Ya creaste tu cuenta",
};

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "Cuenta no encontrada" });

export const createAccountService = ({
  repository,
  photos,
  deletions,
  isDemoUser = () => false,
  requirePhoneCode = false,
  now = () => new Date(),
  phoneVerification,
}: AccountServiceDeps) => {
  const phoneCodeRequired = (userId: string) =>
    requirePhoneCode && !isDemoUser(userId);
  const assertPhone = async (
    userId: string,
    phone: string,
    token: string | undefined,
    message: string,
  ) => {
    if (
      phoneCodeRequired(userId) &&
      !(await phoneVerification?.isVerified(userId, phone, token))
    )
      throw new TRPCError({ code: "PRECONDITION_FAILED", message });
  };
  const requestPhoneCode = (userId: string, phone: string) => {
    // Flag off (or demo): nothing to prove, so never pay for a WhatsApp send.
    if (!phoneCodeRequired(userId)) return Promise.resolve(undefined);
    if (!phoneVerification)
      throw new Error("Signup phone verification is not configured");
    return phoneVerification.requestCode(userId, phone);
  };
  const verifyPhoneCode = async (
    userId: string,
    phone: string,
    code: string,
  ) => {
    if (!phoneVerification)
      throw new Error("Signup phone verification is not configured");
    const proof = await phoneVerification.verifyCode(userId, phone, code);
    return {
      ...proof,
      trialAvailable: !(await repository.isTrialPhoneClaimed(phone)),
    };
  };
  const me = async (clerkUserId: string) => {
    const found = await repository.findContextByClerkUserId(clerkUserId);
    if (!found) return null;
    // The plan whose limits apply now; the panel shows them (gallery, banner).
    return {
      ...found,
      isDemo: isDemoUser(clerkUserId),
      plan: planOf(found.account, now()),
    };
  };

  const onboard = async (
    clerkUserId: string,
    input: z.infer<typeof OnboardSchema>,
  ) => {
    if (signupSlugProblem(input.slug))
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Ese link no está disponible",
      });
    // A photo must be one this user uploaded: never attach someone else's.
    if (!isUnderPrefix(input.photoPublicId, photos.prefixFor(clerkUserId)))
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "La foto no es válida, subila de nuevo",
      });
    try {
      await assertPhone(
        clerkUserId,
        input.whatsapp,
        input.phoneProofToken,
        "Verificá tu WhatsApp con un código antes de crear tu cuenta.",
      );
      // Only a number proven with a code claims its free trial.
      return await repository.onboard(
        clerkUserId,
        input,
        phoneCodeRequired(clerkUserId),
      );
    } catch (error) {
      const violation = uniqueViolation(error);
      if (!violation) throw error;
      throw new TRPCError({
        code: "CONFLICT",
        message:
          CONFLICT_BY_CONSTRAINT[violation.constraint ?? ""] ??
          "Ya existe una cuenta con esos datos",
      });
    }
  };

  const checkSlug = async (
    slug: string,
  ): Promise<{
    available: boolean;
    reason?: "invalid" | "reserved" | "taken";
  }> => {
    const problem = signupSlugProblem(slug);
    if (problem) return { available: false, reason: problem };
    if (await repository.isSlugTaken(slug))
      return { available: false, reason: "taken" };
    return { available: true };
  };

  /** Parameters for a direct browser -> Cloudinary upload into the caller's folder. */
  const signPhotoUpload = (clerkUserId: string) =>
    photos.sign(clerkUserId, "avatar");

  const updateProfile = async (
    accountId: string,
    professionalId: string,
    data: z.infer<typeof UpdateProfileSchema>,
  ) => {
    const row = await repository.updateProfessional(
      accountId,
      professionalId,
      data,
    );
    if (!row) throw notFound();
    return row;
  };

  const editProfile = async (
    accountId: string,
    professionalId: string,
    input: z.infer<typeof EditProfileSchema>,
    clerkUserId?: string,
  ) => {
    let claimPhone = false;
    if (requirePhoneCode) {
      if (!clerkUserId) throw notFound();
      const current = await repository.findContextByClerkUserId(clerkUserId);
      if (
        current?.account.id !== accountId ||
        current.professional.id !== professionalId
      )
        throw notFound();
      claimPhone =
        normalizeArgentineWhatsapp(current.professional.whatsapp ?? "") !==
        input.whatsapp;
      if (claimPhone)
        await assertPhone(
          clerkUserId,
          input.whatsapp,
          input.phoneProofToken,
          "Verificá tu nuevo WhatsApp con un código antes de guardarlo.",
        );
    }
    // A blank optional field arrives absent; on an edit that means "clear it".
    const row = await repository.editProfile(
      accountId,
      professionalId,
      {
        ...input,
        locationName: input.locationName ?? null,
        bio: input.bio ?? null,
      },
      claimPhone,
    );
    if (!row) throw notFound();
    return row;
  };

  /** A photo must be one this user uploaded: never attach or delete someone else's. */
  const assertOwnPhoto = (clerkUserId: string, photoPublicId: string) => {
    if (!isUnderPrefix(photoPublicId, photos.prefixFor(clerkUserId)))
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "La foto no es válida, subila de nuevo",
      });
  };

  /**
   * Saves the new photo with the old file queued, then deletes the old file:
   * a failed save never loses the photo, a failed delete is retried by the cron.
   */
  const updatePhoto = async (
    clerkUserId: string,
    accountId: string,
    professionalId: string,
    photoPublicId: string,
  ) => {
    assertOwnPhoto(clerkUserId, photoPublicId);
    // Only ever delete inside the caller's folder: a seeded or shared asset is never ours to destroy.
    const row = await repository.replacePhoto(
      accountId,
      professionalId,
      photoPublicId,
      photos.prefixFor(clerkUserId),
    );
    if (!row) throw notFound();
    if (row.queued && row.previous) await deletions.flush(row.previous);
    return row.professional;
  };

  const updateDeposit = async (
    accountId: string,
    professionalId: string,
    input: z.infer<typeof UpdateDepositSchema>,
    plan: Plan,
  ) => {
    if (input.depositMode !== "off" && !PLAN_LIMITS[plan].deposits)
      throw new TRPCError({
        code: "FORBIDDEN",
        message:
          "La seña está incluida en el plan Pro. Escribinos por WhatsApp para cambiar de plan.",
      });
    const row = await repository.updateDeposit(
      accountId,
      professionalId,
      input,
    );
    if (!row) throw notFound();
    if (row === "mode_changed")
      throw new TRPCError({
        code: "CONFLICT",
        message:
          "La seña cambió en otra pestaña o dispositivo. Revisá cómo quedó y volvé a guardar.",
      });
    return row;
  };

  const updateSettings = async (
    accountId: string,
    data: z.infer<typeof UpdateAccountSettingsSchema>,
  ) => {
    const row = await repository.updateAccount(accountId, data);
    if (!row) throw notFound();
    return row;
  };

  return {
    me,
    onboard,
    checkSlug,
    signPhotoUpload,
    updateProfile,
    updateSettings,
    updateDeposit,
    editProfile,
    updatePhoto,
    phoneCodeRequired,
    requestPhoneCode,
    verifyPhoneCode,
  };
};
export type AccountService = ReturnType<typeof createAccountService>;
