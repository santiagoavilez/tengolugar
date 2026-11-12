CREATE TABLE "professional_photo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"public_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "professional_photo" ADD CONSTRAINT "professional_photo_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "professional_photo" ADD CONSTRAINT "professional_photo_professional_fk" FOREIGN KEY ("account_id","professional_id") REFERENCES "public"."professional"("account_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "professional_photo_public_id_key" ON "professional_photo" USING btree ("public_id");--> statement-breakpoint
CREATE INDEX "professional_photo_owner_idx" ON "professional_photo" USING btree ("account_id","professional_id","created_at");