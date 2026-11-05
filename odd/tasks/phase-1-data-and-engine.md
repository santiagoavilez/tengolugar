# Phase 1 — Data model and availability engine

## Objective

Persist the booking domain with a database-level guarantee against double booking, compute available slots correctly, and expose the API a barber uses to set up their profile, services and schedule. Phase 2 (public booking) and Phase 3 (panel) build on it.

## Problem / why

Double booking must be impossible even under concurrent requests, so it is enforced by Postgres, not only by application code. See `docs/evaluation-2026-11.md` sections 5 and 6.

**Model change (user decisions, 2026-11-04):** the tenant and billing unit is an **Account** of one of two kinds:

- `individual`: one self-employed barber who pays for themselves. In General Roca barbers are monotributistas, rent a chair or box and move between shops often; the first clients are 4 barbers in one shop whose owner does not use the app. The shop where they work is only profile data of the account (location name and address).
- `shop`: a barbershop owner (Clerk organization) who adds their barbers and is billed per active barber. **Phase 1 only makes the data model ready for it**; owner onboarding, invitations, roles and per-barber billing come in a later phase, when a shop is interested.

Everything (services, schedules, bookings, clients) belongs to the account. Each barber keeps a global public link `/{barbero}`. A barber moving between accounts gets a new professional record; history stays with the old account.

## Scope

- In: Drizzle schema (`Account`, `Professional`, `Service`, `WeeklySchedule`, `ScheduleException`, `Booking`); Zod schemas; SQL migrations with `btree_gist` and the `EXCLUDE` constraint; integration harness on local Docker Postgres with a concurrency test; versioned migrations workflow; pure availability engine for one barber; tRPC API for a signed-in individual barber to create their account and edit their own profile, services, weekly schedule and exceptions; docs.
- Out: public booking endpoints, deposit flow, booking insert (Phase 2); any UI (Phase 3); billing/subscriptions; shop accounts' onboarding, invitations, owner role and per-barber billing; applying migrations to Supabase (the `migrate` CI job does it after merge to `main`, once the secret exists).

## Constraints

- `accountId` is the tenant key: every tenant-owned table carries it and every query filters by it. The account and professional are resolved from `ctx.auth.userId` (Clerk user), never from client input.
- All instants are `timestamptz`; wall-clock rules use `Account.timezone`. Never pass a raw `Date` into Drizzle `sql` templates.
- No logic in routers, no Drizzle in services (router → service → repository).
- User-facing `TRPCError` messages in Spanish; code, docs and identifiers in English.
- TDD: strict, observed RED before GREEN. Runner: Vitest (source: global orchestrator config).
- Every PR documented and tested (enforced by `pr-guard`).

## Delivery

- Strategy: feature branch chain (user choice, 2026-11-04). Tracker branch `feat/phase-1`, draft tracker PR #2 into `main`.
- Budget: about 800 authored changed lines per PR, generated migration snapshots excluded.
- After the model change, S4a (#6), S4b (#7) and S5 (never opened) are superseded: #6 and #7 are closed; S5 commits stay on their branch unmerged. R1–R3 continue the chain on top of S3.

| Slice | Branch | Content | PR |
|---|---|---|---|
| S1 | `feat/phase-1-s1-schema` | T1 | #3 |
| S2 | `feat/phase-1-s2-db-integration` | T2, T8 | #4 |
| S3 | `feat/phase-1-s3-availability` | T3, T4 | #5 |
| ~~S4a/S4b/S5~~ | superseded | ~~T5, T6~~ | ~~#6, #7~~ closed |
| R1 | `feat/phase-1-r1-accounts` | T10 | #8 |
| R2a | `feat/phase-1-r2a-onboarding` | T11 (procedure, onboarding, profile, settings) |#9 |
| R2b | `feat/phase-1-r2b-services` | T11 (services), part of T9 |#10 |
| R3 | `feat/phase-1-r3-schedules` | T12, T9, T7 |#11 |

## Tasks

| ID | Task | Route | Status |
|---|---|---|---|
| T1 | Drizzle schema + Zod schemas + SQL migration with `btree_gist` and `EXCLUDE` (org-tenant version, reworked by T10) | delegated | [x] |
| T2 | Integration harness on local Docker Postgres; double-booking and concurrency tests | delegated | [x] |
| T3 | Pure availability engine for one barber | delegated | [x] |
| T4 | "Any barber" availability — kept: shop accounts will need it | delegated | [x] |
| T5 | ~~Admin API: tenant from Clerk org, barbers, services~~ — superseded by T11 | delegated | superseded |
| T6 | ~~Schedules API with owner/barber roles~~ — superseded by T12 | delegated | superseded |
| T7 | Docs: architecture (data model, time model, double-booking guarantee, tenant isolation), ADR for the time model, CLAUDE.md updates | delegated || [x] |
| T8 | Versioned migrations workflow (`db:generate`, `db:migrate`, CI `integration` and `migrate` jobs, `db:push` banned) | delegated | [x] |
| T9 | Repository integration tests on Docker Postgres proving tenant scoping per account (another account's ids are never read or modified) | delegated || [x] |
| T10 | Remodel to accounts: `Account` (`kind` individual/shop, `name`, `clerkOrgId` unique nullable for shops, `ownerClerkUserId` for individuals, `timezone`, `slotStepMin`, `holdMinutes`, `locationName`/`locationAddress` nullable); `Professional` (`accountId`, `clerkUserId` nullable, unique `(account_id, clerk_user_id)`, globally unique `slug`, deposit/alias, `minLeadMinutes`, `cancellationNote`, `isActive`); `Service` per professional with duration and price; `WeeklySchedule`, `ScheduleException` (per professional), `Booking` (location snapshot); every table carries `accountId`; drop `Tenant`, `ProfessionalService`, `Resource`, whole-shop exceptions; regenerate migrations from scratch (never applied anywhere); adapt harness and integration tests; ADR for the account model | delegated || [x] |
| T11 | API for the signed-in individual barber: `professionalProcedure` (resolves account and professional from `ctx.auth.userId`); onboarding (creates an `individual` account and its professional in one transaction), profile and account update including location name/address (changing shop = editing it), services CRUD with duration and price | delegated || [x] |
| T12 | API for the signed-in barber: weekly schedule (atomic replace, no overlapping rows) and exceptions (own only) | delegated || [x] |

### Decisions taken without asking (review)

- `slug` is globally unique, because the public link is `/{barbero}`.
- Each booking stores a snapshot of the location name and address at booking time, so a client sees the right address after the barber moves.
- Timezone, grid step and hold minutes live on `Account` (a shop sets them for all its barbers); minimum notice, deposit and alias stay per barber.
- Services are per barber (each sets duration and price); a shared shop catalog can be added with shop accounts.
- The any-barber engine and the org capabilities (`capabilities.ts`, `orgProcedure`) stay in the code unused: shop accounts will need them.

## Acceptance criteria

- Postgres rejects an overlapping active booking for the same barber, including under concurrent inserts (integration test).
- The engine returns exactly the free slots for a barber and day, honoring every rule in T3, with tests per rule.
- A barber can read and change only their own account's profile, services, schedule and exceptions (service tests and real-DB integration tests).
- `pnpm format`, `lint`, `typecheck`, `test`, `build` and `test:integration` pass; CI green on every slice.

## Progress / evidence

- 2026-11-04: tracker branch `feat/phase-1` created from `main` (`1997426`).
- 2026-11-04: T8 added at the user's request (Fulbbo applies SQL migrations by hand; this project must not). Drizzle has no down migrations: a revert is a new forward migration.
- 2026-11-04 S1 / T1 done (`50bc35e`): 8 tables, Zod schemas, migrations `0000_base_schema` + `0001_booking_no_overlap`. RED 7 failed → GREEN 26 passed (`@acme/db`). format, lint, typecheck, test, build pass (writer). Parent spot check: db tests 26 passed; both migrations applied cleanly to a throwaway Postgres 17 container and `booking_no_overlap` exists. About 906 authored lines (generated snapshots and lockfile excluded), slightly over the 800 budget; tests and docs kept.

- 2026-11-04 S2 / T2 + T8 done (`7c6186b`, `36eedb2`): harness in `packages/db/src/testing/` applies the real migrations with `migrate()` on Docker Postgres 17 (port 5433, `pnpm db:test:up`), refuses non-localhost URLs (unit-tested). 10 integration tests pass. RED: modules missing → GREEN 10 passed. Parent mutation check: with `0001_booking_no_overlap` emptied, 4 tests fail (overlap, block, revive cancelled, 10-way concurrency) and the 6 allowed-case tests still pass, so the tests depend on the constraint. `db:push` removed; `db:generate`/`db:migrate` added; CI `integration` job (Postgres service) and `migrate` job (push to `main`, secret `SUPABASE_MIGRATIONS_URL` = Supabase Session pooler, warns and skips when unset). About 397 authored lines. The `migrate` job has not run on GitHub yet.

- 2026-11-04 S2 rewritten (`74c6cbe`): GitGuardian flagged the throwaway test DB password (`POSTGRES_PASSWORD: postgres`) as a generic secret. Test containers now use `POSTGRES_HOST_AUTH_METHOD: trust`; the two S2 commits were autosquashed and force-pushed. CI green, including the `integration` job on GitHub.
- 2026-11-04 S3 / T3 + T4 done (`1520868`, rebased onto rewritten S2): pure engine in `packages/api/src/modules/availability/domain/` using `@date-fns/tz` (`TZDate`). RED: modules missing → GREEN 37 engine tests (api total 55). Writer mutation checks: ignoring hold expiry fails 2, inclusive overlap fails 4, not skipping DST-gap times fails 1. DST: nonexistent wall-clock times skipped; repeated fall-back hour offered once (first occurrence). Any-barber candidates sorted by `professionalId`. format, lint, typecheck, test, build pass (writer); parent re-ran api tests (55) and typecheck after the rebase. 665 authored lines.

- 2026-11-04 Model change (user): barber = tenant and billing unit; shop is profile data only. S5 writer stopped (its commits `227aa9e`, `f10abde`, `22e5d6b` stay on `feat/phase-1-s5-admin-schedules`; uncommitted docs in `git stash` "s5 docs WIP"). Plan rewritten: R1 (T10), R2 (T11), R3 (T12, T9, T7). PRs #6 and #7 closed.
- 2026-11-04 Second model decision (user): shops that add their barbers and pay per barber must be supported. Tenant = `Account` with kind individual/shop; Phase 1 builds the model and the individual flow only (user choice). The R1 writer (barber-as-tenant) was stopped before changing any file. T4 and org capabilities kept for shop accounts.

- 2026-11-04 R1 / T10 done (`17e095f`, `f7b9253`, `3cc77b4`, `72fa2dd`): `Account` (individual/shop) with kind CHECKs and one individual account per Clerk user; global slug with format CHECK; composite FKs `(account_id, professional_id)` on every child table and `(professional_id, service_id)` on bookings, so the database rejects cross-account and cross-barber references (`23503`); migrations regenerated from scratch; ADR 0003. RED: schemas collection failure, 24/24 integration failing on old migrations, then 1 failing for the service FK → GREEN db unit 43, integration 27. format, lint, typecheck, test, build pass (writer); parent re-ran integration (27 passed). About 1040 authored lines including the two plan rewrites; over budget, kept as one remodel unit.

- 2026-11-04 R2 / T11 done, split into two PRs (about 1138 lines): R2a `6ef4c36` (`professionalProcedure` resolving `ctx.accountId`/`ctx.professionalId` from `ctx.auth.userId` through an injected resolver; `account.me`, `onboard` creating the individual account and its professional in one transaction, `updateProfile` without slug, `updateSettings`; Spanish `CONFLICT` messages chosen by constraint name) and R2b `b604c02` + `eb4fe8b` (service CRUD per barber; `@acme/db/testing` subpath; api integration suite run by the root `test:integration` after the db suite). RED: 6 schema tests and 5 api test files failing → GREEN db 49, api 75. Mutation check: removing the `accountId` filter from the service repository was first NOT caught (professionalId alone scoped the query); a test pairing account A with barber B's id was added and now fails without the filter. Parent re-ran integration: db 27, api 9. Not covered: two concurrent onboardings of the same user (the unique index guards it, untested). Open for Phase 2: services of an inactive barber are still listable and editable.

- 2026-11-04 R3 / T12 + T9 + T7 done (`56ffce3`, `dd93b54`, `46d5e32`): `schedule.getWeekly`/`setWeekly` (atomic replace, max 70 rows, adjacent shifts allowed, overlaps → `BAD_REQUEST`), `listExceptions` (half-open overlap with `[from, to)`), `createException`, `deleteException`, all own-only via `professionalProcedure`. RED: 4 schema tests and 2 missing api test files → GREEN. Mutation check on all four scoping conditions of the schedule repository: dropping `WeeklySchedule.professionalId` was first not caught; a same-account two-barber test was added and now each condition has a failing test when removed. Docs: `docs/architecture.md` (data, time, isolation, testing), ADR 0004. Parent re-ran: unit db 53, api 92, nextjs 5, pr-guard 9; integration db 27, api 21. About 920 lines, one PR (over budget by ~120; kept with its tests and docs).
- Phase 1 complete. Carried to Phase 2: (1) the `EXCLUDE` constraint still blocks a `pending_deposit` row after its hold expires while the engine treats it as free, so the booking insert must cancel expired holds for that barber in the same transaction before inserting (slot-cleanup-insert pattern, ADR 0004); (2) services of an inactive barber are still listable and editable; (3) concurrent double onboarding is guarded by the unique index but untested.

## Next step

User merges #3 → #4 → #5 → #8 → #9 → #10 → #11, then the tracker #2 into `main`; the `migrate` job applies the migrations once the `SUPABASE_MIGRATIONS_URL` secret exists. Then Phase 2 (public booking and deposits).
