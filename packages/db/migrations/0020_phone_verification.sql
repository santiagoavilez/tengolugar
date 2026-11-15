CREATE TABLE "phone_verification_code" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"phone" text NOT NULL,
	"code_hash" text NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "phone_verification_code_attempts" CHECK ("phone_verification_code"."attempts" between 0 and 5),
	CONSTRAINT "phone_verification_code_phone" CHECK ("phone_verification_code"."phone" ~ '^549[0-9]{10}$')
);
--> statement-breakpoint
CREATE TABLE "phone_verification_proof" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"phone" text NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "phone_verification_proof_account_phone_token_key" UNIQUE("account_id","phone","token_hash"),
	CONSTRAINT "phone_verification_proof_phone" CHECK ("phone_verification_proof"."phone" ~ '^549[0-9]{10}$')
);
--> statement-breakpoint
ALTER TABLE "phone_verification_code" ADD CONSTRAINT "phone_verification_code_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phone_verification_proof" ADD CONSTRAINT "phone_verification_proof_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "phone_verification_code_account_phone_created_idx" ON "phone_verification_code" USING btree ("account_id","phone","created_at");