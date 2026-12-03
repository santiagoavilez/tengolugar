import { pgTable, text, uuid } from "drizzle-orm/pg-core";

import { createdAt, id, timestamptz, updatedAt } from "./_common";
import { Booking } from "./booking";
import { accountIdColumn } from "./catalog";

/**
 * The client's request to be reminded of a booking the day before, by web
 * push. One device per booking (`booking_id` unique: turning it on again
 * replaces the device). Whether the reminder went out lives on the booking
 * (`reminder_sent_at`); `sentAt` here is legacy, no longer read, and goes in a
 * later migration. Deleted with its booking, and when a push fails.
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
}).enableRLS();
