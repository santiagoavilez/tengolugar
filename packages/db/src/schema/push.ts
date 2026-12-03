import { boolean, index, pgTable, text, uuid } from "drizzle-orm/pg-core";

import { createdAt, id, updatedAt } from "./_common";
import { accountIdColumn, professionalFk } from "./catalog";

/**
 * A browser push subscription of one barber's device. `endpoint` is unique
 * across the table: subscribing again from the same browser re-owns the row
 * instead of duplicating it. `isActive` goes false when the push service
 * answers 404/410 (the browser dropped it) or the barber turns it off.
 */
export const PushSubscription = pgTable(
  "push_subscription",
  {
    id: id(),
    accountId: accountIdColumn(),
    professionalId: uuid().notNull(),
    endpoint: text().notNull().unique("push_subscription_endpoint_unique"),
    p256dh: text().notNull(),
    auth: text().notNull(),
    userAgent: text(),
    isActive: boolean().notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    professionalFk("push_subscription_professional_fk", t),
    // Every public booking reads the barber's devices; the FK alone has no index.
    index("push_subscription_professional_idx").on(
      t.accountId,
      t.professionalId,
    ),
  ],
).enableRLS();
