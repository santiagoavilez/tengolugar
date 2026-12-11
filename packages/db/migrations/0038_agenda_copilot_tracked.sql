-- Rows already recorded could not report a resolution: they stay out of the discard rate.
ALTER TABLE "agenda_copilot_usage" ADD COLUMN "tracked" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "agenda_copilot_usage" ALTER COLUMN "tracked" SET DEFAULT true;
