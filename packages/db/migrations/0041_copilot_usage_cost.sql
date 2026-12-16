ALTER TABLE "agenda_copilot_usage" ADD COLUMN "professional_id" uuid;--> statement-breakpoint
ALTER TABLE "agenda_copilot_usage" ADD COLUMN "cost_usd" numeric(12, 8);--> statement-breakpoint
ALTER TABLE "agenda_copilot_usage" ADD CONSTRAINT "agenda_copilot_usage_professional_id_professional_id_fk" FOREIGN KEY ("professional_id") REFERENCES "public"."professional"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "agenda_copilot_usage_professional_created_idx" ON "agenda_copilot_usage" USING btree ("professional_id","created_at");--> statement-breakpoint
CREATE INDEX "agenda_copilot_usage_created_idx" ON "agenda_copilot_usage" USING btree ("created_at");