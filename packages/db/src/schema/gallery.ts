import { index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_common";
import { accountIdColumn, professionalFk } from "./catalog";

/** A photo of the barber's work, shown on the public page ("Trabajos"). */
export const ProfessionalPhoto = pgTable(
  "professional_photo",
  {
    id: id(),
    accountId: accountIdColumn(),
    professionalId: uuid().notNull(),
    /** Cloudinary public id under `{folder}/professionals/{clerkUserId}/gallery/`. */
    publicId: text().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    professionalFk("professional_photo_professional_fk", t),
    // A retried add must not create a second row: removing one would destroy the other's file.
    uniqueIndex("professional_photo_public_id_key").on(t.publicId),
    index("professional_photo_owner_idx").on(
      t.accountId,
      t.professionalId,
      t.createdAt,
    ),
  ],
).enableRLS();
