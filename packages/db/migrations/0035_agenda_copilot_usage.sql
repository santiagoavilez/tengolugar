CREATE TABLE "agenda_copilot_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"model" text NOT NULL,
	"prompt_tokens" integer,
	"cached_prompt_tokens" integer,
	"completion_tokens" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agenda_copilot_usage" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "agenda_copilot_usage" ADD CONSTRAINT "agenda_copilot_usage_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agenda_copilot_usage_account_created_idx" ON "agenda_copilot_usage" USING btree ("account_id","created_at");