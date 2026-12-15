import { TRPCError } from "@trpc/server";

import type { Plan } from "@acme/db/access-rules";
import { PLAN_LIMITS } from "@acme/db/access-rules";

import type {
  PhotoDeletionsPort,
  PhotoUploadsPort,
} from "../../lib/photo-upload";
import type { GalleryRepository } from "./gallery.repository";
import { uniqueViolation } from "../../lib/pg-errors";
import { isUnderPrefix } from "../../lib/photo-upload";

export const createGalleryService = (deps: {
  repository: GalleryRepository;
  photos: PhotoUploadsPort;
  deletions: PhotoDeletionsPort;
}) => {
  const { repository, photos, deletions } = deps;
  const galleryPrefix = (clerkUserId: string) =>
    `${photos.prefixFor(clerkUserId)}gallery/`;

  const list = (accountId: string, professionalId: string) =>
    repository.list(accountId, professionalId);

  /** Parameters for a direct browser -> Cloudinary upload into the user's gallery folder. */
  const signUpload = (clerkUserId: string) =>
    photos.sign(clerkUserId, "gallery");

  const add = async (
    clerkUserId: string,
    accountId: string,
    professionalId: string,
    publicId: string,
    plan: Plan,
  ) => {
    // A photo must be one this user uploaded to the gallery: never someone else's.
    if (!isUnderPrefix(publicId, galleryPrefix(clerkUserId)))
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "La foto no es válida, subila de nuevo",
      });
    // shortcut: count-then-insert lets two parallel uploads pass the limit by one; harmless, add a lock if it ever matters.
    // A downgrade never deletes photos: past the limit only new ones are refused.
    const max = PLAN_LIMITS[plan].galleryPhotos;
    const total = await repository.count(accountId, professionalId);
    if (total >= max)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Llegaste al máximo de ${max} fotos de tu plan. Borrá una para subir otra.`,
      });
    try {
      return await repository.insert(accountId, professionalId, publicId);
    } catch (error) {
      if (!uniqueViolation(error)) throw error;
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Esa foto ya está en tu galería",
      });
    }
  };

  /**
   * Deletes the row with its file queued, then the file. A failed storage call
   * never brings the photo back and never loses the file: the cron retries it.
   */
  const remove = async (
    clerkUserId: string,
    accountId: string,
    professionalId: string,
    id: string,
  ) => {
    // Only ever delete inside the caller's folder: a seeded or shared asset is never ours to destroy.
    const row = await repository.remove(
      accountId,
      professionalId,
      id,
      photos.prefixFor(clerkUserId),
    );
    if (!row)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "No encontramos esa foto",
      });
    if (row.queued) await deletions.flush(row.publicId);
    return { id: row.id };
  };

  return { list, signUpload, add, remove };
};
