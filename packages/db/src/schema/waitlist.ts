import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  pgEnum,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, id, timestamptz, updatedAt } from "./_common";
import { reminderChannel } from "./booking";
import { accountIdColumn, professionalFk } from "./catalog";

/** Time of day the client can come: morning = before 13:00 local. */
export const waitlistBand = pgEnum("waitlist_band", [
  "morning",
  "afternoon",
  "any",
]);
/** `notified` entries still get later slots; `booked` / `expired` never do. */
export const waitlistStatus = pgEnum("waitlist_status", [
  "active",
  "notified",
  "booked",
  "expired",
]);

/**
 * A client waiting for a slot with one barber. `clientPhone` holds digits
 * only (it is how a later booking is matched to the entry). The push device
 * is optional (all three columns or none). `expiresAt` is the end of the
 * preferred day, or 7 days after joining when any day works. One open entry
 * per phone and barber: joining again updates it.
 */
export const WaitlistEntry = pgTable(
  "waitlist_entry",
  {
    id: id(),
    accountId: accountIdColumn(),
    professionalId: uuid().notNull(),
    clientName: text().notNull(),
    clientPhone: text().notNull(),
    /** Local date "YYYY-MM-DD"; null = any day. */
    preferredDate: date({ mode: "string" }),
    preferredBand: waitlistBand().notNull(),
    status: waitlistStatus().notNull().default("active"),
    endpoint: text(),
    p256dh: text(),
    auth: text(),
    expiresAt: timestamptz().notNull(),
    /** Last time the client heard about a freed slot. */
    notifiedAt: timestamptz(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    professionalFk("waitlist_entry_professional_fk", t),
    // Lets a notice reference the entry together with its account.
    unique("waitlist_entry_account_id_unique").on(t.accountId, t.id),
    check(
      "waitlist_entry_device",
      sql`(${t.endpoint} IS NULL) = (${t.p256dh} IS NULL) AND (${t.endpoint} IS NULL) = (${t.auth} IS NULL)`,
    ),
    uniqueIndex("waitlist_entry_open_phone_unique")
      .on(t.professionalId, t.clientPhone)
      .where(sql`${t.status} IN ('active', 'notified')`),
    index("waitlist_entry_professional_idx").on(
      t.accountId,
      t.professionalId,
      t.status,
    ),
  ],
).enableRLS();

/**
 * One entry told about one freed slot (by push, or by the barber on
 * WhatsApp). The unique pair is the claim: nobody hears about a slot twice.
 */
export const WaitlistNotice = pgTable(
  "waitlist_notice",
  {
    id: id(),
    accountId: accountIdColumn(),
    entryId: uuid().notNull(),
    startsAt: timestamptz().notNull(),
    channel: reminderChannel().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // Composite: a notice can never point at another account's entry.
    foreignKey({
      name: "waitlist_notice_entry_fk",
      columns: [t.accountId, t.entryId],
      foreignColumns: [WaitlistEntry.accountId, WaitlistEntry.id],
    }).onDelete("cascade"),
    unique("waitlist_notice_entry_slot_unique").on(t.entryId, t.startsAt),
  ],
).enableRLS();
