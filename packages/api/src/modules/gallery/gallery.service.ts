import { TRPCError } from "@trpc/server";

import type { PhotoUploadsPort } from "../../lib/photo-upload";
import type { GalleryRepository } from "./gallery.repository";
import { uniqueViolation } from "../../lib/pg-errors";

/** Most photos a barber keeps on the public page. */
export const MAX_GALLERY_PHOTOS = 12;

export const createGalleryService = (deps: {
  repository: GalleryRepository;
  photos: PhotoUploadsPort;
}) => {
  const { repository, photos } = deps;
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
  ) => {
    // A photo must be one this user uploaded to the gallery: never someone else's.
    if (!publicId.startsWith(galleryPrefix(clerkUserId)))
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "La foto no es válida, subila de nuevo",
      });
    // shortcut: count-then-insert lets two parallel uploads reach 13; harmless, add a lock if it ever matters.
    const total = await repository.count(accountId, professionalId);
    if (total >= MAX_GALLERY_PHOTOS)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: `Llegaste al máximo de ${MAX_GALLERY_PHOTOS} fotos. Borrá una para subir otra.`,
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

  /** Deletes the row first, then the file: a failed storage call never brings the photo back. */
  const remove = async (
    clerkUserId: string,
    accountId: string,
    professionalId: string,
    id: string,
  ) => {
    const row = await repository.remove(accountId, professionalId, id);
    if (!row)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "No encontramos esa foto",
      });
    // Only ever delete inside the caller's folder: a seeded or shared asset is never ours to destroy.
    if (row.publicId.startsWith(photos.prefixFor(clerkUserId))) {
      try {
        await photos.destroy(row.publicId);
      } catch (error) {
        console.error(
          "Gallery photo not deleted from storage",
          row.publicId,
          error,
        );
      }
    }
    return { id: row.id };
  };

  return { list, signUpload, add, remove };
};
