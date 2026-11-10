CREATE TYPE "public"."waitlist_band" AS ENUM('morning', 'afternoon', 'any');--> statement-breakpoint
CREATE TYPE "public"."waitlist_status" AS ENUM('active', 'notified', 'booked', 'expired');--> statement-breakpoint
CREATE TABLE "waitlist_entry" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"client_name" text NOT NULL,
	"client_phone" text NOT NULL,
	"preferred_date" date,
	"preferred_band" "waitlist_band" NOT NULL,
	"status" "waitlist_status" DEFAULT 'active' NOT NULL,
	"endpoint" text,
	"p256dh" text,
	"auth" text,
	"expires_at" timestamp with time zone NOT NULL,
	"notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waitlist_entry_account_id_unique" UNIQUE("account_id","id"),
	CONSTRAINT "waitlist_entry_device" CHECK (("waitlist_entry"."endpoint" IS NULL) = ("waitlist_entry"."p256dh" IS NULL) AND ("waitlist_entry"."endpoint" IS NULL) = ("waitlist_entry"."auth" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "waitlist_notice" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"entry_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"channel" "reminder_channel" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "waitlist_notice_entry_slot_unique" UNIQUE("entry_id","starts_at")
);
--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_entry" ADD CONSTRAINT "waitlist_entry_professional_fk" FOREIGN KEY ("account_id","professional_id") REFERENCES "public"."professional"("account_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_notice" ADD CONSTRAINT "waitlist_notice_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "waitlist_notice" ADD CONSTRAINT "waitlist_notice_entry_fk" FOREIGN KEY ("account_id","entry_id") REFERENCES "public"."waitlist_entry"("account_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "waitlist_entry_open_phone_unique" ON "waitlist_entry" USING btree ("professional_id","client_phone") WHERE "waitlist_entry"."status" IN ('active', 'notified');--> statement-breakpoint
CREATE INDEX "waitlist_entry_professional_idx" ON "waitlist_entry" USING btree ("account_id","professional_id","status");