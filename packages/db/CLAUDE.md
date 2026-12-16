# packages/db

Drizzle ORM client and schema over PostgreSQL (Supabase). Phase 1 schema: accounts (individual barber or shop), barbers, services, schedules and bookings, with a database-level double-booking guarantee.

Code principles (SOLID, KISS, YAGNI, DRY): see the root `CLAUDE.md`, section "Code principles".

## Structure

```
src/
  client.ts       # `db` (node-postgres locally, postgres.js against the Supabase pooler); import from @acme/db/client
  timeouts.ts     # statement/lock timeouts applied to every connection
  schema/         # account, catalog, schedule, booking, relations; barrel in index.ts
  schemas.ts      # drizzle-zod Create/Update schemas for admin-managed tables; OnboardSchema, CheckSlugSchema
  onboarding-rules.ts # pure rules shared by API and web: slugify, RESERVED_SLUGS, slugProblem, normalizeArgentineWhatsapp
  index.ts        # re-exports drizzle-orm helpers + schema; `db` is exported as a TYPE only
  testing/        # integration harness, exported as @acme/db/testing
migrations/       # raw SQL that Drizzle cannot express (see migrations/README.md)
drizzle.config.ts
```

## Commands

```bash
pnpm --filter @acme/db db:generate # offline; writes migrations/ (inline dummy POSTGRES_URL is fine)
POSTGRES_URL=<localhost url> pnpm --filter @acme/db db:migrate # applies pending migrations; ALWAYS pass an explicit URL
# db:migrate sets lock_timeout = 5s: a migration that waits for a lock fails (55P03) instead of stalling app queries; re-run the deploy when traffic is low.
pnpm db:studio
pnpm --filter @acme/db test
pnpm db:test:up && pnpm test:integration && pnpm db:test:down # real Postgres 17 on :5433 (Docker)
pnpm --filter @acme/db typecheck
```

## Conventions

- EVERY table except `Account` has an `accountId` column (FK to `Account.id`, the tenant). A table without it is a cross-business data leak waiting to happen. Deliberate non-tenant exceptions are `trial_phone` (normalized phone primary key and creation time, no account FK; anti-abuse claims survive account deletion), `signup_phone_code` and `signup_phone_proof` (owned by Clerk user id before an account exists; the same checks as client verification), and `rate_limit` (`key`, `window_start`, `count`): per-IP abuse counters written before any barber is resolved, with no tenant data; `schema.test.ts` pins its columns, so never add one that identifies a business or a client. Tables that belong to a barber (`service`, `weekly_schedule`, `schedule_exception`, `booking`, `professional_photo`) also reference it with the composite FK `(account_id, professional_id) -> professional(account_id, id)` (use `professionalFk`), so a row can never point at another account's barber.
- Schema files are split by domain under `src/schema/` and re-exported from `src/schema/index.ts`.
- Zod schemas for table-bound input are derived with `drizzle-zod` in `src/schemas.ts`; they omit server-owned fields (id, accountId, timestamps). Update schemas are the create schema made `.partial()`.
- Onboarding rules (slug, reserved words, Argentine WhatsApp) are pure functions in `src/onboarding-rules.ts` with their own tests; `OnboardSchema` has Spanish messages because the web form shows them as-is. `professional.photo_public_id` and `bio` are nullable in the DB (a barber invited by a shop may not have a photo yet) but required by onboarding.
- Primary keys are `uuid().primaryKey().defaultRandom()`; FKs use `onDelete: "restrict"`; deletion is soft (`isActive`).
- Money is an integer in whole currency units (ARS has no practical cents). Never floats.
- Schedules are minutes since local midnight (`startMinute`/`endMinute`, 0..1440) plus `dayOfWeek` (0 = Sunday), wall-clock in `Account.timezone`. Absolute moments are always `timestamptz`.
- Name unique constraints explicitly: unnamed ones embed the camelCase key.
- Constraints Drizzle cannot express (for example `EXCLUDE USING gist` against double-booking, which needs `btree_gist`) go in a custom migration (`drizzle-kit generate --custom --name <name>`); never edit an applied one. `booking_no_overlap` is the double-booking guarantee; see `migrations/README.md`. Do not apply migrations to a remote DB without explicit authorization.
- BOOK-002 reuses `Booking`: historical manual appointments are completed and retain the real `createdAt` default. The existing `booking_no_overlap` predicate already excludes completed rows, so no SQL change is needed. `BookingDurationSchema` validates manual appointments at 5–720 minutes; blocks are not limited ("Resto del día"). BOOK-003 is enforced by reciprocal reads under the same transaction-scoped professional advisory lock in the booking/schedule repositories, not by a new database constraint; raw SQL writers must follow that protocol too. Integration tests exercise the real concurrent repository paths.
- Coordinates and similar loose values: decide the type once per ADR, do not improvise.
- Never re-export `./client` as a value from `index.ts`: it opens a live connection and would leak Node-only code into client bundles.
- `./testing` subpath (`@acme/db/testing`): the integration harness (`testDb`, `setupTestDb`, `truncateAll`, `seedAccount`, `seedProfessional`, `seedBooking`, `pgErrorCode`) for other packages. Test-only; never export it from the main barrel.
- Never pass a raw `Date` into a Drizzle `sql` template (breaks on one of the two drivers); use `.toISOString()` with an explicit `::timestamptz` cast.

## How to test

Vitest, node environment, `src/**/*.test.ts`. Unit tests must not need a database.

Tests that need Postgres are `src/**/*.integration.test.ts`: excluded from `pnpm test`, run with `pnpm test:integration` (config `vitest.integration.config.ts`) against `TEST_DATABASE_URL` (default `postgres://postgres:postgres@localhost:5433/turno_barberia_test`, started by `pnpm db:test:up`). The harness in `src/testing/` refuses any host other than localhost/127.0.0.1/postgres, drops and recreates `public` and `drizzle`, applies the REAL `migrations/` with Drizzle's `migrate()`, and truncates between tests. Never point it at a shared database.

## Migrations workflow

### Agenda copilot usage

`schema/agenda-copilot-usage.ts` defines the RLS-enabled `agenda_copilot_usage` table, with a required account FK and an `(account_id, created_at)` index for monthly usage. It has no prompt or client fields. Missing provider token counts stay null. `resolution` (`agenda_copilot_resolution`, migration `0037`) is what the professional did with a proposal or day log card; null for other outcomes and for cards left open. `tracked` (migration `0038`, default false) is set true by the copilot service, which returns the card's `usageId`; older rows and rows from an older deployment stay false; only tracked cards count toward the discard rate. `professional_id` (nullable, `ON DELETE SET NULL` so a deleted professional's spend stays in the global budget) and `cost_usd` (`numeric(12,8)`) came with migration `0041`, plus a `created_at` index for the cross-account monthly sum; `0042` priced the older rows at the default token prices.

`schema/agenda-copilot-trace.ts` (migration `0039`, RLS enabled) stores one masked trace per copilot call: `id` is the usage row's id (no FK: the usage write is best effort), `accountId` (FK, cascade), the masked `prompt`, masked tool `calls` (jsonb) and `promptVersion`, indexed by `created_at` for the 30-day purge. The text arrives masked from the API (`maskTrace`); this table must never receive raw client text.

### WhatsApp verification tables

`schema/phone-verification.ts` adds `phone_verification_code` (salted code hash, five-attempt counter, expiry/consumption and delivery time) and `phone_verification_proof` (opaque proof hash and ninety-day expiry). Both have restrictive account FKs and normalized phone checks. The code account/phone/time index supports the rolling paid-send budget; the proof account/phone/hash key supports scoped verification. Request and attempt serialization is owned by the API service/repository, not a client input.

For T1, migration generation is deliberately delegated to the parent: **parent: run pnpm db:generate**. Do not deploy the schema change without the generated SQL and metadata. Integration setup applies real migrations; `TRUNCATE account ... CASCADE` also clears these account-owned tables.

### Workflow

0. Pre-release only: the migrations were regenerated from scratch while nothing had been applied anywhere. After the first `main` deploy they are append-only (see `migrations/README.md`).
1. Edit `src/schema/`, run `db:generate`, commit the SQL and `meta/`.
2. SQL Drizzle cannot express (EXCLUDE, triggers, REVOKE, seed data): `drizzle-kit generate --custom --name <name>`.
3. Merging to `main` applies pending migrations (`deploy.yml`, before the Vercel deploy; tracked in `drizzle.__drizzle_migrations`).
4. No down migrations: a revert is a new forward migration. Never edit an applied one.
5. `db:push` is banned for any shared database.

## Do NOT

- Add a table without `accountId` except the documented abuse/signup tables (see Conventions).
- Import `db` into services (it is injected into repositories).
- Edit an applied SQL migration; add a new one.
- Import from `../fulbito`; a copied Fulbbo table still needs `accountId` and this repo's migration flow (ADR 0005).

## Row level security

Every table in `public` must have RLS enabled (no policies): it shields Supabase's Data API roles (`anon`, `authenticated`), while the app connects as `postgres`, which has `rolbypassrls = true` (verified in production 2026-12-03), so tenant isolation stays in the repositories. The migration is applied by the deploy with the same `POSTGRES_URL`; `ALTER TABLE` needs table ownership, which `postgres` has. A least-privilege app role would need its own policies first. RLS is declared in the Drizzle schema: every `pgTable(...)` ends with `.enableRLS()`, so `db:generate` emits the `ENABLE ROW LEVEL SECURITY` statement and the snapshot agrees (`0034_rls_all_tables`). A new table declares `.enableRLS()` too; `src/__tests__/integration/rls.integration.test.ts` fails otherwise (TEN-003, `docs/audit/TENANT_ISOLATION.md`).
