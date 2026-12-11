CREATE TABLE "agenda_copilot_trace" (
	"id" uuid PRIMARY KEY NOT NULL,
	"account_id" uuid NOT NULL,
	"prompt" text NOT NULL,
	"calls" jsonb NOT NULL,
	"prompt_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "agenda_copilot_trace" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "agenda_copilot_trace" ADD CONSTRAINT "agenda_copilot_trace_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agenda_copilot_trace_created_idx" ON "agenda_copilot_trace" USING btree ("created_at");