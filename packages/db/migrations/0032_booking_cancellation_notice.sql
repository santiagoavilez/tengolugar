ALTER TABLE "booking" ADD COLUMN "cancellation_reason" text;--> statement-breakpoint
ALTER TABLE "booking" ADD COLUMN "cancellation_notice_sent_at" timestamp with time zone;