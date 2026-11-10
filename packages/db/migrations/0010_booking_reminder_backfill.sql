-- Reminders pushed before 0009 were recorded only on booking_reminder.sent_at:
-- copy them to the booking so a booking already reminded is never reminded again.
UPDATE "booking" AS b
SET "reminder_sent_at" = r."sent_at", "reminder_channel" = 'push'
FROM "booking_reminder" AS r
WHERE r."booking_id" = b."id"
  AND r."sent_at" IS NOT NULL
  AND b."reminder_sent_at" IS NULL;
