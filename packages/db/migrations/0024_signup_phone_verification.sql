CREATE TABLE "signup_phone_code" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clerk_user_id" text NOT NULL,
	"phone" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signup_phone_code_attempts" CHECK ("signup_phone_code"."attempts" between 0 and 5),
	CONSTRAINT "signup_phone_code_phone" CHECK ("signup_phone_code"."phone" ~ '^549[0-9]{10}$')
);
--> statement-breakpoint
CREATE TABLE "signup_phone_proof" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clerk_user_id" text NOT NULL,
	"phone" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "signup_phone_proof_user_phone_token_key" UNIQUE("clerk_user_id","phone","token_hash"),
	CONSTRAINT "signup_phone_proof_phone" CHECK ("signup_phone_proof"."phone" ~ '^549[0-9]{10}$')
);
--> statement-breakpoint
CREATE TABLE "trial_phone" (
	"phone" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "trial_phone_phone" CHECK ("trial_phone"."phone" ~ '^549[0-9]{10}$')
);
--> statement-breakpoint
CREATE INDEX "signup_phone_code_user_phone_created_idx" ON "signup_phone_code" USING btree ("clerk_user_id","phone","created_at");--> statement-breakpoint
-- Backfill (BPV S7): numbers already in use cannot open another trial.
INSERT INTO "trial_phone" ("phone")
SELECT DISTINCT "whatsapp" FROM "professional"
WHERE "whatsapp" ~ '^549[0-9]{10}$'
ON CONFLICT DO NOTHING;
