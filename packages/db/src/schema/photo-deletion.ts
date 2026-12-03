import { pgTable, text } from "drizzle-orm/pg-core";

import { createdAt } from "./_common";
import { accountIdColumn } from "./catalog";

/**
 * A stored photo (Cloudinary public id) whose row is gone and whose file must
 * be deleted. Written in the same transaction that drops the reference, so a
 * failed or interrupted delete is never forgotten; cleared once the file is
 * gone, retried by the daily cron. The FK keeps an account with pending files
 * from being deleted before them.
 */
export const PhotoDeletion = pgTable("photo_deletion", {
  publicId: text().primaryKey(),
  accountId: accountIdColumn(),
  createdAt: createdAt(),
}).enableRLS();
