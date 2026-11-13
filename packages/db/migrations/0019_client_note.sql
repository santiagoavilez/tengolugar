CREATE TABLE "client_note" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"professional_id" uuid NOT NULL,
	"client_key" text NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_note_professional_client_key" UNIQUE("professional_id","client_key"),
	CONSTRAINT "client_note_length" CHECK (char_length("client_note"."note") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "client_note" ADD CONSTRAINT "client_note_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_note" ADD CONSTRAINT "client_note_professional_fk" FOREIGN KEY ("account_id","professional_id") REFERENCES "public"."professional"("account_id","id") ON DELETE restrict ON UPDATE no action;