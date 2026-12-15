CREATE TYPE "public"."paid_plan" AS ENUM('basico', 'pro');--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "plan" "paid_plan" DEFAULT 'pro' NOT NULL;