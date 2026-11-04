-- Custom migration (hand-written; Drizzle cannot express EXCLUDE constraints).
-- Double-booking guarantee: no two ACTIVE bookings of the same professional
-- may overlap in time. Half-open ranges '[)' let back-to-back slots coexist;
-- cancelled/completed/no_show rows do not block.
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
ALTER TABLE booking ADD CONSTRAINT booking_no_overlap
  EXCLUDE USING gist (professional_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
  WHERE (status IN ('pending_deposit', 'confirmed'));
