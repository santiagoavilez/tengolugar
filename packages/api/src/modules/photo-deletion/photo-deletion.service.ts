import type { PhotoUploadsPort } from "../../lib/photo-upload";
import type { PhotoDeletionRepository } from "./photo-deletion.repository";

/** Files the daily cron retries per run; small, each destroy waits up to 5 s. */
const RETRY_BATCH = 20;

export const createPhotoDeletionService = (deps: {
  repository: PhotoDeletionRepository;
  photos: Pick<PhotoUploadsPort, "destroy">;
}) => {
  const { repository, photos } = deps;

  /**
   * Deletes a queued file and clears it from the queue. Never throws: a
   * failure leaves it queued for the cron (destroy treats "not found" as done,
   * so retrying a file already gone just clears it).
   */
  const flush = async (publicId: string) => {
    try {
      await photos.destroy(publicId);
      await repository.clear(publicId);
      return true;
    } catch (error) {
      console.error(
        "Photo not deleted yet, the cron retries it",
        publicId,
        error,
      );
      return false;
    }
  };

  /** For the daily cron. Stops at the first failure: storage is likely down. */
  const retryPending = async () => {
    let deleted = 0;
    for (const { publicId } of await repository.listPending(RETRY_BATCH)) {
      if (!(await flush(publicId))) return { deleted, stopped: true };
      deleted++;
    }
    return { deleted, stopped: false };
  };

  return { flush, retryPending };
};

export type PhotoDeletionService = ReturnType<
  typeof createPhotoDeletionService
>;
