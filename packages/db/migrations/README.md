# Migrations

`drizzle-kit generate` writes SQL migrations (and `meta/` snapshots) here.
Generating is offline; applying them to a database is a separate, explicit
step that is NOT part of this repo's scripts yet.

- `0000_base_schema.sql`: generated from `src/schema/` (tables, enums, FKs,
  uniques, CHECKs, the availability index).
- `0001_booking_no_overlap.sql`: CUSTOM, hand-written
  (`drizzle-kit generate --custom --name <name>`). Drizzle's DSL cannot express
  `EXCLUDE USING gist`, so it enables `btree_gist` and adds
  `booking_no_overlap`:

  ```sql
  EXCLUDE USING gist (professional_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&)
  WHERE (status IN ('pending_deposit', 'confirmed'))
  ```

  This constraint IS the double-booking guarantee. Application code only
  pre-filters slots; Postgres rejects the loser of a race with SQLSTATE
  `23P01`. Ranges are half-open, so back-to-back bookings are allowed, and
  `cancelled`/`completed`/`no_show` rows do not block.

Rules:

- Never edit an applied migration; add a new one.
- Anything Drizzle cannot express (extensions, EXCLUDE constraints, triggers,
  seed data) goes in a custom migration, never in ad-hoc SQL.
- Keep custom SQL idempotent where possible (`IF NOT EXISTS`).
- Regenerate with `pnpm --filter @acme/db db:generate` (needs `POSTGRES_URL`
  set only to satisfy the config; it never connects).
