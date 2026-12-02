ALTER TYPE "public"."booking_status" ADD VALUE 'expired';--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "deposit_reminder_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "pay_at_venue" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "late_proof" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "late_resolved_at" timestamp with time zone;