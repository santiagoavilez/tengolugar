import type { db as DbClient } from "@acme/db";
import { and, count, desc, eq, ProfessionalPhoto } from "@acme/db";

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

  const remove = async (
    accountId: string,
    professionalId: string,
    id: string,
  ) => {
    const [row] = await db
      .delete(ProfessionalPhoto)
      .where(
        and(owned(accountId, professionalId), eq(ProfessionalPhoto.id, id)),
      )
      .returning({
        id: ProfessionalPhoto.id,
        publicId: ProfessionalPhoto.publicId,
      });
    return row ?? null;
  };

  return { list, count: countPhotos, insert, remove };
};

export type GalleryRepository = ReturnType<typeof createGalleryRepository>;
