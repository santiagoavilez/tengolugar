CREATE TYPE "public"."account_kind" AS ENUM('individual', 'shop');--> statement-breakpoint
CREATE TYPE "public"."schedule_exception_kind" AS ENUM('break', 'day_off', 'vacation');--> statement-breakpoint
CREATE TYPE "public"."booking_cancelled_by" AS ENUM('client', 'professional');--> statement-breakpoint
CREATE TYPE "public"."booking_kind" AS ENUM('appointment', 'block');--> statement-breakpoint
CREATE TYPE "public"."booking_status" AS ENUM('pending_deposit', 'confirmed', 'cancelled', 'completed', 'no_show');--> statement-breakpoint
CREATE TABLE "account" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "account_kind" NOT NULL,
	"name" text NOT NULL,
	"clerk_org_id" text,
	"owner_clerk_user_id" text,
	"timezone" text DEFAULT 'America/Argentina/Buenos_Aires' NOT NULL,
	"slot_step_min" smallint DEFAULT 30 NOT NULL,
	"hold_minutes" smallint DEFAULT 30 NOT NULL,
	"location_name" text,
	"location_address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_clerk_org_id_unique" UNIQUE("clerk_org_id"),
	CONSTRAINT "account_shop_has_org" CHECK ("account"."kind" <> 'shop' or "account"."clerk_org_id" is not null),
	CONSTRAINT "account_individual_has_owner" CHECK ("account"."kind" <> 'individual' or "account"."owner_clerk_user_id" is not null)
);
--> statement-breakpoint
CREATE TABLE "professional" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"clerk_user_id" text,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"whatsapp" text,
	"transfer_alias" text,
	"deposit_amount" integer,
	"min_lead_minutes" smallint DEFAULT 30 NOT NULL,
	"cancellation_note" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "professional_slug_unique" UNIQUE("slug"),
	CONSTRAINT "professional_account_id_unique" UNIQUE("account_id","id"),
	CONSTRAINT "professional_account_clerk_user_unique" UNIQUE("account_id","clerk_user_id"),
	CONSTRAINT "professional_slug_format" CHECK ("professional"."slug" ~ '^[a-z0-9-]+$')
);
--> statement-breakpoint
CREATE TABLE "service" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"name" text NOT NULL,
	"duration_min" smallint NOT NULL,
	"price" integer NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "service_professional_id_unique" UNIQUE("professional_id","id"),
	CONSTRAINT "service_duration_positive" CHECK ("service"."duration_min" > 0),
	CONSTRAINT "service_price_non_negative" CHECK ("service"."price" >= 0)
);
--> statement-breakpoint
CREATE TABLE "schedule_exception" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"kind" "schedule_exception_kind" NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "schedule_exception_range" CHECK ("schedule_exception"."ends_at" > "schedule_exception"."starts_at")
);
--> statement-breakpoint
CREATE TABLE "weekly_schedule" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"day_of_week" smallint NOT NULL,
	"start_minute" smallint NOT NULL,
	"end_minute" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "weekly_schedule_day_range" CHECK ("weekly_schedule"."day_of_week" between 0 and 6),
	CONSTRAINT "weekly_schedule_minute_range" CHECK ("weekly_schedule"."start_minute" >= 0 and "weekly_schedule"."start_minute" < "weekly_schedule"."end_minute" and "weekly_schedule"."end_minute" <= 1440)
);
--> statement-breakpoint
CREATE TABLE "booking" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"service_id" uuid,
	"location_name" text,
	"location_address" text,
	"kind" "booking_kind" NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"status" "booking_status" NOT NULL,
	"hold_expires_at" timestamp with time zone,
	"client_name" text,
	"client_phone" text,
	"access_token" text,
	"deposit_amount" integer,
	"deposit_proof_public_id" text,
	"deposit_proof_uploaded_at" timestamp with time zone,
	"deposit_resolved_at" timestamp with time zone,
	"deposit_rejection_reason" text,
	"cancelled_by" "booking_cancelled_by",
	"cancelled_at" timestamp with time zone,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_access_token_unique" UNIQUE("access_token"),
	CONSTRAINT "booking_range" CHECK ("booking"."ends_at" > "booking"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "professional" ADD CONSTRAINT "professional_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service" ADD CONSTRAINT "service_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "service" ADD CONSTRAINT "service_professional_fk" FOREIGN KEY ("account_id","professional_id") REFERENCES "public"."professional"("account_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_exception" ADD CONSTRAINT "schedule_exception_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedule_exception" ADD CONSTRAINT "schedule_exception_professional_fk" FOREIGN KEY ("account_id","professional_id") REFERENCES "public"."professional"("account_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_schedule" ADD CONSTRAINT "weekly_schedule_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_schedule" ADD CONSTRAINT "weekly_schedule_professional_fk" FOREIGN KEY ("account_id","professional_id") REFERENCES "public"."professional"("account_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_professional_fk" FOREIGN KEY ("account_id","professional_id") REFERENCES "public"."professional"("account_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking" ADD CONSTRAINT "booking_service_fk" FOREIGN KEY ("professional_id","service_id") REFERENCES "public"."service"("professional_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "account_individual_owner_unique" ON "account" USING btree ("owner_clerk_user_id") WHERE "account"."kind" = 'individual';--> statement-breakpoint
CREATE INDEX "booking_professional_starts_idx" ON "booking" USING btree ("professional_id","starts_at");