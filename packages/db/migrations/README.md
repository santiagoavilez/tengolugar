# Migrations

`drizzle-kit generate` writes SQL migrations (and `meta/` snapshots) here.
Generating is offline. Applying is `pnpm --filter @acme/db db:migrate`
(`src/migrate-cli.ts`, Drizzle's migrator; history in `drizzle.__drizzle_migrations`).
It prints `Applied: <tags>` or `Nothing to apply (N migrations already applied)`,
and on failure the full error (message, pg `code`/`detail`) to stderr with exit 1.

- `0000_base_schema.sql`: generated from `src/schema/` (tables, enums, FKs
  including the composite `(account_id, professional_id)` tenant FKs, uniques,
  CHECKs, the availability index).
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

- `0002_professional_photo_bio.sql`: generated, additive: `professional.photo_public_id` and `professional.bio` (both nullable).
- `0003_booking_note.sql`: generated, additive: `booking.note` (nullable free text; blocks keep their label there, e.g. "Trámite").
- `0004_push_subscription.sql`: generated, additive: new `push_subscription` table (a barber device for web push; globally unique `endpoint`, composite `(account_id, professional_id)` FK, `is_active`).
- `0005_push_subscription_professional_idx.sql`: generated, additive: index on `push_subscription(account_id, professional_id)` (every public booking reads the barber's devices; the composite FK alone does not index the referencing side).
- `0006_notification.sql`: generated, additive: new `notification` table (the barber's event history: `notification_kind` enum, title/body/url, `read_at` null while unread, composite `(account_id, professional_id)` FK). Two indexes: `(account_id, professional_id, created_at desc, id desc)` for the newest-first list and its cursor, and a partial one on unread rows for the bell's count.
- `0008_booking_attendance.sql`: generated, additive: `booking.attendance_marked_at` (nullable; set when the barber marks `completed` / `no_show`).
- `0009_booking_reminder_sent.sql`: generated, additive: `reminder_channel` enum (`push`, `whatsapp_manual`), `booking.reminder_sent_at` + `booking.reminder_channel` (nullable, CHECK `booking_reminder_pair`: both null or both set). The day-before reminder is claimed on the booking, whatever the channel.
- `0010_booking_reminder_backfill.sql`: CUSTOM data backfill: copies `booking_reminder.sent_at` to the booking as channel `push`, so a booking reminded before 0009 is not reminded again. `booking_reminder.sent_at` is no longer read (drop it in a later migration).
- `0012_rate_limit.sql`: generated, additive: `rate_limit` (`key`, `window_start`, `count`, primary key `(key, window_start)`), the per-IP abuse counters of the public mutations. No `account_id` on purpose (no tenant data).
- `0011_waitlist.sql`: generated, additive: `waitlist_band` / `waitlist_status` enums, `waitlist_entry` (a client waiting for a slot with one barber: preferred date or any day, band, optional push device under CHECK `waitlist_entry_device`, `expires_at`; partial unique `(professional_id, client_phone)` while `active`/`notified`) and `waitlist_notice` (one entry told about one freed slot, composite FK `(account_id, entry_id)` so it never points at another account's entry; unique `(entry_id, starts_at)` is the claim).

Rules:

- Pre-release exception: these two files were regenerated from scratch (the
  account remodel, ADR 0003) ONLY because no migration had ever been applied to
  a shared database. After the first deploy to `main` runs the `migrate` job,
  migrations are append-only and this exception is gone.
- Never edit an applied migration; add a new one.
- Anything Drizzle cannot express (extensions, EXCLUDE constraints, triggers,
  seed data) goes in a custom migration, never in ad-hoc SQL.
- Keep custom SQL idempotent where possible (`IF NOT EXISTS`).
- Regenerate with `pnpm --filter @acme/db db:generate` (needs `POSTGRES_URL`
  set only to satisfy the config; it never connects).

## Workflow

1. Edit the schema, run `db:generate`, commit the SQL and `meta/`.
2. Use `drizzle-kit generate --custom --name <name>` for SQL Drizzle cannot
   express (EXCLUDE, triggers, REVOKE, seed data).
3. Merging to `main` runs `.github/workflows/deploy.yml`: `db:migrate`
   against Supabase, then the Vercel Deploy Hook. Vercel's Git deploys for
   `main` are off, so production never serves code ahead of its schema. Runs
   are serialized (`concurrency: deploy-main`). Migrations never run from the
   Vercel build.
4. There are no down migrations. To revert, add a new forward migration.
5. `db:push` is banned for any shared database: it skips history and custom SQL.
6. Integration tests (`pnpm test:integration`) apply these same files to a
   throwaway Postgres, so what CI tests is what production gets.

### Secret `SUPABASE_MIGRATIONS_URL`

Repo secret read by `deploy.yml` as `POSTGRES_URL`. It must be the
Supabase **Session pooler** connection string (port 5432, IPv4). The direct
`db.<ref>.supabase.co` host is IPv6-only and GitHub runners cannot reach it. If
the secret is empty the step prints an `::error::` and fails, preventing the
production deploy. Migration failures also stop the deploy.

### Secret `VERCEL_DEPLOY_HOOK_URL`

Vercel Deploy Hook for the `main` branch (Project → Settings → Git → Deploy
Hooks). Without it `deploy.yml` fails: nothing reaches production.

- `0007_booking_reminder.sql`: generated, additive: new `booking_reminder` table (the client's device for the day-before reminder; `booking_id` unique with ON DELETE CASCADE, `sent_at` set once sent).
- `0021_booking_reminder_whatsapp_api.sql`: generated, additive: `whatsapp_api` joins the `reminder_channel` enum (the cron reminding through the WhatsApp API). `ADD VALUE` cannot be used in the transaction that adds it, so never put a statement that writes this value in the same deploy batch.
- `0023_account_access.sql`: generated, additive: `access_status` enum (`trial`, `active`, `suspended`), `account.access_status` (default `trial`) and `account.access_until` (default `now() + 30 days`). `now()` is evaluated once per statement, so every existing account gets the same 30 days from the deploy; new accounts get 30 days from onboarding. Set by hand from `/admin` (payments are outside the app); the rule lives in `@acme/db/access-rules`.
- `0024_signup_phone_verification.sql`: generated, additive: `signup_phone_code` / `signup_phone_proof` (barber WhatsApp code before the account exists, keyed by Clerk user id) and `trial_phone` (one free trial per number, no `account_id` so it survives account deletion). Hand-appended backfill: every existing `professional.whatsapp` in `549XXXXXXXXXX` form is inserted into `trial_phone`; no existing row changes.
- `0034_rls_all_tables.sql`: generated from `.enableRLS()` in the schema, no data change: `ENABLE ROW LEVEL SECURITY` on all 21 tables (production already has it on all of them, so the effect is none). `ALTER TABLE` still takes an `ACCESS EXCLUSIVE` lock per table even when RLS is already on, and the statements lock `account` then `professional`, the reverse of the profile and deposit saves, so a save that overlaps the deploy can deadlock with it. Accepted risk: `db:migrate` uses `lock_timeout = 5s` inside one transaction, so the deploy fails safe and is re-run; merge to `main` at a quiet hour.
- `0038_agenda_copilot_tracked.sql`: generated, additive: `agenda_copilot_usage.tracked` (`DEFAULT false NOT NULL`). Existing rows, and rows the previous deployment writes while a deploy rolls out, stay `false`; the copilot service sets `true` on every row it records, because it returns the `usageId` a card reports with.
- `0040_account_plan.sql`: generated, additive: `paid_plan` enum (`basico`, `pro`) and `account.plan` (`DEFAULT 'pro' NOT NULL`), so every existing account is Pro. Free is derived from lapsed access (`planOf` in `@acme/db/access-rules`), never stored. Set from `/admin`.
