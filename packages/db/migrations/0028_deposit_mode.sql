CREATE TYPE "public"."deposit_mode" AS ENUM('off', 'transfer');--> statement-breakpoint
ALTER TABLE "professional" ADD COLUMN "deposit_mode" "deposit_mode" DEFAULT 'off' NOT NULL;--> statement-breakpoint
-- Keep any professional who already opted in (deposit_enabled) on transfers.
UPDATE "professional" SET "deposit_mode" = 'transfer' WHERE "deposit_enabled";--> statement-breakpoint
ALTER TABLE "professional" ADD CONSTRAINT "professional_deposit_transfer_terms" CHECK ("professional"."deposit_mode" <> 'transfer' OR ("professional"."deposit_amount" > 0 AND length(btrim("professional"."transfer_alias")) > 0));