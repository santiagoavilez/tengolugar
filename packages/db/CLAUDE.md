# packages/db

Drizzle ORM client and schema over PostgreSQL (Supabase). Phase 1 schema: booking domain with a database-level double-booking guarantee.

## Structure

```
src/
  client.ts       # `db` (node-postgres locally, postgres.js against the Supabase pooler); import from @acme/db/client
  timeouts.ts     # statement/lock timeouts applied to every connection
  schema/         # tenant, catalog, schedule, booking, relations; barrel in index.ts
  schemas.ts      # drizzle-zod Create/Update schemas for admin-managed tables
  index.ts        # re-exports drizzle-orm helpers + schema; `db` is exported as a TYPE only
migrations/       # raw SQL that Drizzle cannot express (see migrations/README.md)
drizzle.config.ts
```

## Commands

```bash
pnpm --filter @acme/db db:generate # offline; writes migrations/ (inline dummy POSTGRES_URL is fine)
pnpm db:push                       # from the repo root; needs POSTGRES_URL in .env
pnpm db:studio
pnpm --filter @acme/db test
pnpm --filter @acme/db typecheck
```

## Conventions

- EVERY table has a `tenantId` column (the Clerk organization id). No exceptions; a table without it is a cross-business data leak waiting to happen.
- Schema files are split by domain under `src/schema/` and re-exported from `src/schema/index.ts`.
- Zod schemas for table-bound input are derived with `drizzle-zod` in `src/schemas.ts`; they omit server-owned fields (id, tenantId, timestamps). Update schemas are the create schema made `.partial()`.
- Primary keys are `uuid().primaryKey().defaultRandom()`; FKs use `onDelete: "restrict"`; deletion is soft (`isActive`).
- Money is an integer in whole currency units (ARS has no practical cents). Never floats.
- Schedules are minutes since local midnight (`startMinute`/`endMinute`, 0..1440) plus `dayOfWeek` (0 = Sunday), wall-clock in `Tenant.timezone`. Absolute moments are always `timestamptz`.
- Name unique constraints explicitly: unnamed ones embed the camelCase key.
- Constraints Drizzle cannot express (for example `EXCLUDE USING gist` against double-booking, which needs `btree_gist`) go in a custom migration (`drizzle-kit generate --custom --name <name>`); never edit an applied one. `booking_no_overlap` is the double-booking guarantee; see `migrations/README.md`. Do not apply migrations to a remote DB without explicit authorization.
- Coordinates and similar loose values: decide the type once per ADR, do not improvise.
- Never re-export `./client` as a value from `index.ts`: it opens a live connection and would leak Node-only code into client bundles.
- Never pass a raw `Date` into a Drizzle `sql` template (breaks on one of the two drivers); use `.toISOString()` with an explicit `::timestamptz` cast.

## How to test

Vitest, node environment, `src/**/*.test.ts`. Unit tests must not need a database. Tests that need Postgres are integration tests and run separately (added in the next slice).

## Do NOT

- Add a table without `tenantId`.
- Import `db` into services (it is injected into repositories).
- Edit an applied SQL migration; add a new one.
- Import Fulbbo schema or code.
