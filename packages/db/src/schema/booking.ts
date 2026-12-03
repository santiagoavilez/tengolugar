import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, id, timestamptz, updatedAt } from "./_common";
import { accountIdColumn, professionalFk, Service } from "./catalog";

export const bookingKind = pgEnum("booking_kind", ["appointment", "block"]);
export const bookingStatus = pgEnum("booking_status", [
  "pending_deposit",
  "confirmed",
  "cancelled",
  "completed",
  "no_show",
  "expired",
]);
/** How the day-before reminder went out (`whatsapp_api` = the cron, through Meta). */
export const reminderChannel = pgEnum("reminder_channel", [
  "push",
  "whatsapp_manual",
  "whatsapp_api",
]);
export const bookingCancelledBy = pgEnum("booking_cancelled_by", [
  "client",
  "professional",
]);

/**
 * Appointments and manual blocks. The no-overlap guarantee for active
 * statuses is an EXCLUDE constraint added by a custom migration
 * (see migrations/README.md); Drizzle cannot express it.
 */
export const Booking = pgTable(
  "booking",
  {
    id: id(),
    accountId: accountIdColumn(),
    professionalId: uuid().notNull(),
    serviceId: uuid(),
    /** Snapshot of the account location at booking time. */
    locationName: text(),
    locationAddress: text(),
    kind: bookingKind().notNull(),
    startsAt: timestamptz().notNull(),
    endsAt: timestamptz().notNull(),
    status: bookingStatus().notNull(),
    /**
     * The service's price when booked (whole currency units), so a later
     * price change never rewrites income. Null on blocks and on bookings
     * made before it existed: readers fall back to the service's price.
     */
    price: integer(),
    /** Free text, used by blocks ("Trámite"). */
    note: text(),
    holdExpiresAt: timestamptz(),
    clientName: text(),
    clientPhone: text(),
    accessToken: text().unique("booking_access_token_unique"),
    /** Whole currency units. */
    depositAmount: integer(),
    /** Snapshot of the transfer alias at booking time: later edits never redirect a pending payment. */
    depositAlias: text(),
    depositProofPublicId: text(),
    depositProofUploadedAt: timestamptz(),
    depositResolvedAt: timestamptz(),
    depositRejectionReason: text(),
    depositReminderSentAt: timestamptz(),
    payAtVenue: boolean().notNull().default(false),
    lateProof: boolean().notNull().default(false),
    lateResolvedAt: timestamptz(),
    cancelledBy: bookingCancelledBy(),
    cancelledAt: timestamptz(),
    cancellationReason: text(),
    /** Claim kept when Meta accepted the notice or the outcome is unknown. */
    cancellationNoticeSentAt: timestamptz(),
    /** When the barber last marked `completed` / `no_show` (attendance). */
    attendanceMarkedAt: timestamptz(),
    /**
     * When the day-before reminder went out, and how. Set together, only
     * through a claim (`WHERE reminder_sent_at IS NULL`), so no client gets two.
     */
    reminderSentAt: timestamptz(),
    reminderChannel: reminderChannel(),
    /** Clerk user id of the staff member who created it. */
    createdBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    professionalFk("booking_professional_fk", t),
    // MATCH SIMPLE: a NULL service_id (blocks) skips the check.
    foreignKey({
      name: "booking_service_fk",
      columns: [t.professionalId, t.serviceId],
      foreignColumns: [Service.professionalId, Service.id],
    }).onDelete("restrict"),
    check("booking_range", sql`${t.endsAt} > ${t.startsAt}`),
    check(
      "booking_reminder_pair",
      sql`(${t.reminderSentAt} IS NULL) = (${t.reminderChannel} IS NULL)`,
    ),
    index("booking_professional_starts_idx").on(t.professionalId, t.startsAt),
    index("booking_starts_idx").on(t.startsAt),
  ],
).enableRLS();
