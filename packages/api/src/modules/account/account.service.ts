import type { z } from "zod";
import { TRPCError } from "@trpc/server";

import type {
  EditProfileSchema,
  OnboardSchema,
  UpdateAccountSettingsSchema,
  UpdateProfileSchema,
} from "@acme/db";
import { signupSlugProblem } from "@acme/db";

import type { PhotoUploadsPort } from "../../lib/photo-upload";
import type { AccountRepository } from "./account.repository";
import { uniqueViolation } from "../../lib/pg-errors";

export interface AccountServiceDeps {
  repository: AccountRepository;
  photos: PhotoUploadsPort;
  /** The demo barber's session (`/probar`); the panel says so. */
  isDemoUser?: (clerkUserId: string) => boolean;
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
  isDemoUser = () => false,
}: AccountServiceDeps) => {
  const me = async (clerkUserId: string) => {
    const found = await repository.findContextByClerkUserId(clerkUserId);
    return found ? { ...found, isDemo: isDemoUser(clerkUserId) } : null;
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
    if (!input.photoPublicId.startsWith(photos.prefixFor(clerkUserId)))
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "La foto no es válida, subila de nuevo",
      });
    try {
      return await repository.onboard(clerkUserId, input);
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
  ) => {
    // A blank optional field arrives absent; on an edit that means "clear it".
    const row = await repository.editProfile(accountId, professionalId, {
      ...input,
      locationName: input.locationName ?? null,
      bio: input.bio ?? null,
    });
    if (!row) throw notFound();
    return row;
  };

  /** A photo must be one this user uploaded: never attach or delete someone else's. */
  const assertOwnPhoto = (clerkUserId: string, photoPublicId: string) => {
    if (!photoPublicId.startsWith(photos.prefixFor(clerkUserId)))
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "La foto no es válida, subila de nuevo",
      });
  };

  /** Saves the new photo first, then deletes the old one: a failed save never loses the photo. */
  const updatePhoto = async (
    clerkUserId: string,
    accountId: string,
    professionalId: string,
    photoPublicId: string,
  ) => {
    assertOwnPhoto(clerkUserId, photoPublicId);
    const row = await repository.replacePhoto(
      accountId,
      professionalId,
      photoPublicId,
    );
    if (!row) throw notFound();
    // Only ever delete inside the caller's folder: a seeded or shared asset is never ours to destroy.
    const previous = row.previous;
    if (
      previous &&
      previous !== photoPublicId &&
      previous.startsWith(photos.prefixFor(clerkUserId))
    ) {
      try {
        await photos.destroy(previous);
      } catch (error) {
        // The new photo is saved; an undeleted old one is cleanup, not a failure.
        console.error("Old profile photo not deleted", previous, error);
      }
    }
    return row.professional;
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
    editProfile,
    updatePhoto,
  };
};
export type AccountService = ReturnType<typeof createAccountService>;
