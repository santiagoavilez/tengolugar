CREATE TYPE "public"."reminder_channel" AS ENUM('push', 'whatsapp_manual');--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "reminder_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "reminder_channel" "reminder_channel";--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_reminder_pair" CHECK (("booking"."reminder_sent_at" IS NULL) = ("booking"."reminder_channel" IS NULL));