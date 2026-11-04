import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, id, timestamptz, updatedAt } from "./_common";
import { Professional, Resource, Service, tenantIdColumn } from "./catalog";

export const bookingKind = pgEnum("booking_kind", ["appointment", "block"]);
export const bookingStatus = pgEnum("booking_status", [
  "pending_deposit",
  "confirmed",
  "cancelled",
  "completed",
  "no_show",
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
    tenantId: tenantIdColumn(),
    professionalId: uuid()
      .notNull()
      .references(() => Professional.id, { onDelete: "restrict" }),
    serviceId: uuid().references(() => Service.id, { onDelete: "restrict" }),
    resourceId: uuid().references(() => Resource.id, { onDelete: "restrict" }),
    kind: bookingKind().notNull(),
    startsAt: timestamptz().notNull(),
    endsAt: timestamptz().notNull(),
    status: bookingStatus().notNull(),
    holdExpiresAt: timestamptz(),
    clientName: text(),
    clientPhone: text(),
    accessToken: text().unique("booking_access_token_unique"),
    /** Whole currency units. */
    depositAmount: integer(),
    depositProofPublicId: text(),
    depositProofUploadedAt: timestamptz(),
    depositResolvedAt: timestamptz(),
    depositRejectionReason: text(),
    cancelledBy: bookingCancelledBy(),
    cancelledAt: timestamptz(),
    /** Clerk user id of the staff member who created it. */
    createdBy: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("booking_range", sql`${t.endsAt} > ${t.startsAt}`),
    index("booking_tenant_professional_starts_idx").on(
      t.tenantId,
      t.professionalId,
      t.startsAt,
    ),
  ],
);
