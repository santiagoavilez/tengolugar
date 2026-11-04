# packages/db

Drizzle ORM client and schema over PostgreSQL (Supabase). Phase 0: the schema barrel is intentionally empty.

## Structure

```
src/
  client.ts       # `db` (node-postgres locally, postgres.js against the Supabase pooler); import from @acme/db/client
  timeouts.ts     # statement/lock timeouts applied to every connection
  schema/index.ts # table barrel (Phase 1 adds tables here)
  index.ts        # re-exports drizzle-orm helpers + schema; `db` is exported as a TYPE only
migrations/       # raw SQL that Drizzle cannot express (see migrations/README.md)
drizzle.config.ts
```

## Commands

```bash
pnpm db:push                       # from the repo root; needs POSTGRES_URL in .env
pnpm db:studio
pnpm --filter @acme/db test
pnpm --filter @acme/db typecheck
```

## Conventions

- EVERY table has a `tenantId` column (the Clerk organization id). No exceptions; a table without it is a cross-business data leak waiting to happen.
- Schema files are split by domain under `src/schema/` and re-exported from `src/schema/index.ts`.
- Zod schemas for table-bound input are derived with `drizzle-zod` and live next to the tables.
- Constraints Drizzle cannot express (for example `EXCLUDE USING gist` against double-booking, which needs `btree_gist`) go in `migrations/*.sql`. `db:push` does NOT run them.
- Coordinates and similar loose values: decide the type once per ADR, do not improvise.
- Never re-export `./client` as a value from `index.ts`: it opens a live connection and would leak Node-only code into client bundles.
- Passing a raw `Date` into a Drizzle `sql` template breaks on one of the two drivers; use `.toISOString()` with an explicit cast.

## How to test

Vitest, node environment, `src/**/*.test.ts`. Unit tests must not need a database. Tests that need Postgres are integration tests and run separately (none yet).

## Do NOT

- Add a table without `tenantId`.
- Import `db` into services (it is injected into repositories).
- Edit an applied SQL migration; add a new one.
- Import Fulbbo schema or code.
