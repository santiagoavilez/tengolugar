CREATE TYPE "public"."access_status" AS ENUM('trial', 'active', 'suspended');--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "access_status" "access_status" DEFAULT 'trial' NOT NULL;--> statement-breakpoint
ALTER TABLE "account" ADD COLUMN "access_until" timestamp with time zone DEFAULT now() + interval '30 days' NOT NULL;