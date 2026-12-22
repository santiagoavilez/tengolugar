# Architecture

## Layout

```
apps/nextjs        Web app + PWA (Next.js 15 App Router)
packages/api       tRPC backend, modular monolith (modules/<domain>)
packages/db        Drizzle client + schema + raw SQL migrations
packages/ui        shadcn/ui primitives
tooling/*          eslint, prettier, tailwind, typescript configs, CI setup action
scripts/pr-guard   CI check: source changes need tests AND docs
```

## Request flow

```
Browser -> Next.js (Clerk middleware) -> /api/trpc -> appRouter
        -> module router (thin) -> service (business logic, DI) -> repository (Drizzle) -> Postgres
```

Server Components call the same router in-process through `~/trpc/server`; Client Components use the HTTP link through `~/trpc/react`.

## Layers inside a module

| Layer      | Responsibility                                        | May import             |
| ---------- | ----------------------------------------------------- | ---------------------- |
| Router     | Input validation (Zod), calls the service             | service, `trpc.ts`     |
| Service    | Business rules; throws `TRPCError` (Spanish messages) | repository type, ports |
| Repository | Drizzle queries only                                  | `@acme/db`             |

Dependencies are injected through factory functions (`createXService({ repository, ... })`), wired once at the top of the router file. Modules collaborate through ports: the consumer defines the interface, the provider implements an adapter.

## Multitenancy

The tenant and billing unit is the **Account** (ADR 0003): `individual` (one self-employed barber; their shop is only location text) or `shop` (an owner's Clerk organization with barbers, billed per active barber; data model only in Phase 1). Every table except `Account` has an `accountId` column and every repository query filters by it. The server resolves the account from the Clerk session, never from client input. Barber-owned rows (`service`, `weekly_schedule`, `schedule_exception`, `booking`) also carry the composite FK `(account_id, professional_id) -> professional(account_id, id)`, so the database itself rejects a row pointing at another account's barber. Each barber has a globally unique `slug` for the public link `/{slug}`; customer-facing routes resolve the barber from it, never from a client-supplied account id. A booking stores a snapshot of the location at booking time.

## Data model

Every table except `Account` carries `accountId`. Schema: `packages/db/src/schema/`. Deletion is soft (`isActive`); money is an integer in whole currency units (ARS has no practical cents).

```
Account (kind: individual | shop; timezone, slotStepMin, holdMinutes, cancellationWindowHours, location text)
  1--* Professional   (barber; globally unique slug; deposit, alias, minLeadMinutes)
  1--* Service        (per professional: duration, price)
  1--* WeeklySchedule (per professional: dayOfWeek + startMinute/endMinute)
  1--* ScheduleException (per professional: break | day_off | vacation, startsAt/endsAt)
  1--* Booking        (appointment | block; pending_deposit, confirmed, cancelled, completed, no_show)
```

An `individual` account is one self-employed barber; a `shop` is an owner's Clerk organization with several barbers (data model only in Phase 1). See [ADR 0003](adr/0003-accounts-individual-and-shop.md).

## Time model

Full rationale in [ADR 0004](adr/0004-time-model-and-double-booking.md).

- Wall-clock rules (weekly shifts, the slot grid) are minutes since local midnight plus `dayOfWeek` (0 = Sunday), interpreted in `Account.timezone` (IANA). They are never stored as instants, because "09:00" must stay 09:00 across DST changes.
- Everything that happened or will happen at a point in time (bookings, exceptions, hold expiry) is a `timestamptz` instant.
- Two shifts on the same day may touch (09:00-13:00 and 13:00-18:00) but not overlap; ranges are half-open everywhere.
- The availability engine (`modules/availability/domain/`) converts between the two. It is pure: input rows and an injected `now`, output slot instants. DST: a wall-clock time that does not exist (spring forward) is skipped; a repeated hour (fall back) is offered once, at its first occurrence. Details in the engine README.
- Never pass a raw `Date` into a Drizzle `sql` template (the two drivers disagree); use `.toISOString()` with `::timestamptz`.

## Double-booking guarantee

Postgres enforces it: `booking_no_overlap` is `EXCLUDE USING gist (professional_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE status IN ('pending_deposit', 'confirmed')` (needs `btree_gist`). Two concurrent inserts for the same barber and overlapping time cannot both commit; the loser gets SQLSTATE `23P01`. Cancelled, completed and no-show rows do not block, and back-to-back slots are allowed (half-open range).

The availability engine is pure and only proposes slots. It can be stale by the time the client books, so the constraint (not the engine, not an app-level check) is the source of truth. Phase 2's booking insert relies on it and maps `23P01` to "slot taken" (for the any-barber case it first tries the next candidate). A `pending_deposit` row keeps blocking in Postgres after `holdExpiresAt` until it is cancelled, so Phase 2 must cancel expired holds (the engine already ignores them).

## Tenant isolation

Three layers, because mocks cannot prove any of them:

1. The account and barber are resolved server-side from the Clerk user (`professionalProcedure` sets `ctx.accountId` and `ctx.professionalId`), never from client input; Zod strips ownership fields.
2. Every repository query filters by `accountId` AND `professionalId`, so another barber's id behaves as not found (`NOT_FOUND`, never `FORBIDDEN`).
3. The database refuses cross-account rows: barber-owned tables reference `professional` with the composite FK `(account_id, professional_id)`, and `booking (professional_id, service_id)` ties a booking to its own barber's service (`23503`).

Real-database integration tests (`*.integration.test.ts`) seed two accounts and assert reads, updates and deletes never cross, including the "account A's id with barber B's id" pairing.

## Database migrations

Versioned SQL migrations applied with `db:migrate`; `db:push` is banned for shared databases. Workflow and rules: `packages/db/CLAUDE.md` and `packages/db/migrations/README.md`.

## Testing layers

| Layer                                                                    | Where                          | Needs   | Command                                                         |
| ------------------------------------------------------------------------ | ------------------------------ | ------- | --------------------------------------------------------------- |
| Unit (schemas, engine, services, routers)                                | `src/**/*.test.ts`             | nothing | `pnpm test`                                                     |
| Integration (real Postgres 17: constraints, concurrency, tenant scoping) | `src/**/*.integration.test.ts` | Docker  | `pnpm db:test:up && pnpm test:integration && pnpm db:test:down` |

The harness (`@acme/db/testing`) applies the real migrations and refuses non-localhost URLs. The db and api integration suites run sequentially because they share one database.

## Auth and capabilities

Clerk provides identity and organizations. Roles apply to shop accounts only (individual barbers own their account and have no roles; nothing calls the role code yet). Roles: `org:admin` (owner) and `org:member` (barber). The role policy is a pure map in `packages/api/src/auth/capabilities.ts`; `orgProcedure(capability)` enforces it. Current capabilities: `view_all_agendas`, `manage_staff`, `manage_services` (owner); `manage_own_agenda`, `approve_own_deposits` (owner + barber).

## Middleware

`apps/nextjs/src/middleware.ts` is private by default. Public routes are an explicit allow-list (home, sign-in, offline, PWA assets, tRPC which authorizes per procedure).

## PWA

`manifest.json` (start URL `/agenda`) and a minimal service worker that only serves `/offline` when navigation fails. No push, no data caching yet.

## Quality gate

CI (`.github/workflows/ci.yml`) runs on PRs into `main`, in the merge queue and by hand (`workflow_dispatch`), as four parallel jobs: `quality` (format, lint, lint:ws, typecheck and the pr-guard step on PRs), `unit`, `unit-shifted` (the unit tests one year ahead) and `integration-build` (integration tests on a Postgres service, then build). A final `ci` job passes only when all four pass; it is the check the `protect-main` ruleset requires, so keep its name. A push to `main` runs `deploy.yml` (migrations, then the Vercel deploy), not CI. PRs between feature branches don't run CI; each slice is checked locally before pushing. Rule and rationale: root `CLAUDE.md`.

## Status

Phase 1 delivers the data model, the availability engine and the API for a signed-in individual barber (onboarding, profile, services, weekly schedule and exceptions). Public booking (Phase 2) and the panel UI (Phase 3) are next; see `odd/tasks/`.
