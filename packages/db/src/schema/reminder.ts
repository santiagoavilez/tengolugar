import { pgTable, text, uuid } from "drizzle-orm/pg-core";

import { createdAt, id, timestamptz, updatedAt } from "./_common";
import { Booking } from "./booking";
import { accountIdColumn } from "./catalog";

/**
 * The client's request to be reminded of a booking the day before, by web
 * push. One device per booking (`booking_id` unique: turning it on again
 * replaces the device). `sentAt` is set once the reminder went out, so the
 * daily cron never sends it twice. Deleted with its booking, and when the
 * push service answers 404/410.
 */
export const BookingReminder = pgTable("booking_reminder", {
  id: id(),
  accountId: accountIdColumn(),
  bookingId: uuid()
    .notNull()
    .unique("booking_reminder_booking_unique")
    .references(() => Booking.id, { onDelete: "cascade" }),
  endpoint: text().notNull(),
  p256dh: text().notNull(),
  auth: text().notNull(),
  sentAt: timestamptz(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});
