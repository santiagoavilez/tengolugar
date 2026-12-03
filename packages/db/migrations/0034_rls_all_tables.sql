-- TEN-003: the app connects with a role that bypasses RLS, so no policies are needed.
-- Enabling RLS with zero policies denies the Supabase Data API roles (anon, authenticated)
-- every row. Production already has it through Supabase's auto-RLS; this makes any other
-- environment (local, a new project, a contributor's) behave the same. Idempotent.
ALTER TABLE "account" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "booking" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "booking_reminder" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "client_note" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "notification" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "phone_verification_code" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "phone_verification_proof" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "photo_deletion" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "professional" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "professional_photo" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "push_subscription" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "rate_limit" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "schedule_exception" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "service" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "signup_phone_code" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "signup_phone_proof" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "trial_phone" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "waitlist_entry" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "waitlist_notice" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "weekly_schedule" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "whatsapp_message" ENABLE ROW LEVEL SECURITY;
