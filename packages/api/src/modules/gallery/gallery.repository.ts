import type { db as DbClient } from "@acme/db";
import {
  and,
  count,
  desc,
  eq,
  PhotoDeletion,
  ProfessionalPhoto,
} from "@acme/db";

type DbType = typeof DbClient;

export const createGalleryRepository = (db: DbType) => {
  const owned = (accountId: string, professionalId: string) =>
    and(
      eq(ProfessionalPhoto.accountId, accountId),
      eq(ProfessionalPhoto.professionalId, professionalId),
    );

  // Newest first, as the public page shows them.
  const list = (accountId: string, professionalId: string) =>
    db
      .select({
        id: ProfessionalPhoto.id,
        publicId: ProfessionalPhoto.publicId,
      })
      .from(ProfessionalPhoto)
      .where(owned(accountId, professionalId))
      .orderBy(desc(ProfessionalPhoto.createdAt), desc(ProfessionalPhoto.id));

  const countPhotos = async (accountId: string, professionalId: string) => {
    const [row] = await db
      .select({ total: count() })
      .from(ProfessionalPhoto)
      .where(owned(accountId, professionalId));
    return row?.total ?? 0;
  };

  const insert = async (
    accountId: string,
    professionalId: string,
    publicId: string,
  ) => {
    const [row] = await db
      .insert(ProfessionalPhoto)
      .values({ accountId, professionalId, publicId })
      .returning({
        id: ProfessionalPhoto.id,
        publicId: ProfessionalPhoto.publicId,
      });
    if (!row) throw new Error("gallery insert returned no row");
    return row;
  };

  /**
   * Deletes the row and, in the same transaction, queues its file for
   * deletion when it lives under `ownPrefix` (the caller's folder), so the
   * file reference is never lost. `queued` says whether it was.
   */
  const remove = (
    accountId: string,
    professionalId: string,
    id: string,
    ownPrefix: string,
  ) =>
    db.transaction(async (tx) => {
      const [row] = await tx
        .delete(ProfessionalPhoto)
        .where(
          and(owned(accountId, professionalId), eq(ProfessionalPhoto.id, id)),
        )
        .returning({
          id: ProfessionalPhoto.id,
          publicId: ProfessionalPhoto.publicId,
        });
      if (!row) return null;
      const queued = row.publicId.startsWith(ownPrefix);
      if (queued)
        await tx
          .insert(PhotoDeletion)
          .values({ publicId: row.publicId, accountId })
          .onConflictDoNothing();
      return { ...row, queued };
    });

  return { list, count: countPhotos, insert, remove };
};

export type GalleryRepository = ReturnType<typeof createGalleryRepository>;
