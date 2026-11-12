import type { db as DbClient } from "@acme/db";
import { asc, eq, PhotoDeletion } from "@acme/db";

type DbType = typeof DbClient;

/**
 * The deletion queue across every account: a system job (the cron), like the
 * reminders. Rows are written by the gallery and account repositories, inside
 * the transaction that drops the reference.
 */
export const createPhotoDeletionRepository = (db: DbType) => {
  // Oldest first, so a stuck file never starves the rest of a batch forever.
  const listPending = (limit: number) =>
    db
      .select({ publicId: PhotoDeletion.publicId })
      .from(PhotoDeletion)
      .orderBy(asc(PhotoDeletion.createdAt))
      .limit(limit);

  const clear = async (publicId: string) => {
    await db.delete(PhotoDeletion).where(eq(PhotoDeletion.publicId, publicId));
  };

  return { listPending, clear };
};

export type PhotoDeletionRepository = ReturnType<
  typeof createPhotoDeletionRepository
>;
