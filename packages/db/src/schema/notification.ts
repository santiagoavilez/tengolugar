import { sql } from "drizzle-orm";
import { index, pgEnum, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { createdAt, id, timestamptz } from "./_common";
import { accountIdColumn, professionalFk } from "./catalog";

export const notificationKind = pgEnum("notification_kind", [
  "booking_created",
  "booking_cancelled",
  "booking_rescheduled",
  "deposit_proof_uploaded",
]);

/**
 * One event the barber was told about (the same title and body as the push),
 * kept so they can read it later. `url` is where tapping it goes. Unread while
 * `readAt` is null.
 */
export const Notification = pgTable(
  "notification",
  {
    id: id(),
    accountId: accountIdColumn(),
    professionalId: uuid().notNull(),
    kind: notificationKind().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    url: text().notNull(),
    readAt: timestamptz(),
    createdAt: createdAt(),
  },
  (t) => [
    professionalFk("notification_professional_fk", t),
    // The list: one barber's rows, newest first, `id` breaks ties for the cursor.
    index("notification_professional_created_idx").on(
      t.accountId,
      t.professionalId,
      t.createdAt.desc(),
      t.id.desc(),
    ),
    // The bell's unread count only scans unread rows.
    index("notification_unread_idx")
      .on(t.accountId, t.professionalId)
      .where(sql`${t.readAt} is null`),
  ],
).enableRLS();
