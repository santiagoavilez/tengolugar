ALTER TABLE "booking" ADD COLUMN "deposit_alias" text;--> statement-breakpoint
-- Bookings made before the snapshot show the alias their professional has now.
UPDATE "booking" AS b
SET "deposit_alias" = NULLIF(btrim(p."transfer_alias"), '')
FROM "professional" AS p
WHERE p."id" = b."professional_id"
  AND p."account_id" = b."account_id"
  AND b."deposit_amount" IS NOT NULL
  AND b."deposit_alias" IS NULL;
