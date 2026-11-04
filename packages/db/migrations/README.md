# Raw SQL migrations

Drizzle's schema DSL cannot express everything this product needs. The most
important example is the `EXCLUDE USING gist` constraint that prevents
overlapping appointments for the same barber (it needs the `btree_gist`
extension). Constraints, triggers, extensions and seed data of that kind live
here as plain `.sql` files, applied by hand (or by the deploy pipeline) after
`pnpm db:push`.

Conventions:

- One file per change, numbered: `0001_enable_btree_gist.sql`.
- Idempotent where possible (`CREATE EXTENSION IF NOT EXISTS`, `IF NOT EXISTS`).
- Every tenant-scoped table keeps a `tenant_id` column (Clerk organization id).
- Never edit an applied file; add a new one.

`db:push` does not run these files. Phase 1 adds the first ones.
