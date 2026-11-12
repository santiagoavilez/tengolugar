import { db } from "@acme/db/client";

import { cloudinaryPhotos } from "../../lib/cloudinary-photos";
import { createPhotoDeletionRepository } from "./photo-deletion.repository";
import { createPhotoDeletionService } from "./photo-deletion.service";

/** One queue for every photo kind (avatar, gallery); injected as `deletions`. */
export const photoDeletions = createPhotoDeletionService({
  repository: createPhotoDeletionRepository(db),
  photos: cloudinaryPhotos,
});

/** For the daily cron. */
export const retryPhotoDeletions = () => photoDeletions.retryPending();
