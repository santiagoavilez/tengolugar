CREATE TYPE "public"."whatsapp_message_category" AS ENUM('authentication', 'utility');--> statement-breakpoint
CREATE TYPE "public"."whatsapp_message_outcome" AS ENUM('sent', 'failed', 'unconfirmed');--> statement-breakpoint
CREATE TABLE "whatsapp_message" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid,
	"booking_id" uuid,
	"template" text NOT NULL,
	"category" "whatsapp_message_category" NOT NULL,
	"wamid" text,
	"outcome" "whatsapp_message_outcome" NOT NULL,
	"phone_last3" text NOT NULL,
	"estimated_cost_usd" numeric(10, 4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "whatsapp_message_phone_last3" CHECK ("whatsapp_message"."phone_last3" ~ '^[0-9]{0,3}$')
);
--> statement-breakpoint
ALTER TABLE "whatsapp_message" ADD CONSTRAINT "whatsapp_message_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_message" ADD CONSTRAINT "whatsapp_message_booking_id_booking_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."booking"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "whatsapp_message_account_created_idx" ON "whatsapp_message" USING btree ("account_id","created_at");