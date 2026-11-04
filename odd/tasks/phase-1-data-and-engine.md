# Phase 1 — Data model and availability engine

## Objective

Persist the booking domain (tenants, barbers, services, schedules, bookings) with a database-level guarantee against double booking, compute available slots correctly, and expose the admin API that the panel (Phase 3) and public booking (Phase 2) will consume.

## Problem / why

Phase 2 (public booking) and Phase 3 (panel) both depend on a correct data model and slot calculation. Double booking must be impossible even under concurrent requests, so it is enforced by Postgres, not only by application code. See `docs/evaluation-2026-11.md` sections 5 and 6.

## Scope

- In: Drizzle schema for `Tenant`, `Professional`, `Service`, `ProfessionalService`, `WeeklySchedule`, `ScheduleException`, `Resource`, `Booking`; Zod schemas; SQL migration with `btree_gist` and the `EXCLUDE` constraint; integration test harness on local Docker Postgres with a concurrency test; pure availability engine (single barber and "any barber"); tRPC admin API for tenant bootstrap, barbers, services/prices, weekly schedules and exceptions; docs and CLAUDE.md updates.
- Out: public booking endpoints, deposit flow, booking insert with `23P01` retry (Phase 2); any UI (Phase 3); applying migrations to the Supabase project (needs explicit user authorization).

## Constraints

- Every table carries `tenantId`; the tenant maps 1:1 to a Clerk organization.
- All instants are `timestamptz`; wall-clock times are converted with `Tenant.timezone`. Never pass a raw `Date` into Drizzle `sql` templates.
- No logic in routers, no Drizzle in services (router → service → repository).
- User-facing `TRPCError` messages in Spanish; code, docs and identifiers in English.
- TDD: strict, observed RED before GREEN. Runner: Vitest (source: global orchestrator config).
- Every PR documented and tested (enforced by `pr-guard`).

## Delivery

- Strategy: feature branch chain (user choice, 2026-11-04). Tracker branch `feat/phase-1`, draft tracker PR into `main`; slice 1 targets `feat/phase-1`, each later slice targets the previous slice branch.
- Budget: about 800 authored changed lines per PR (user's standing budget), generated migration snapshots excluded.
- Forecast: about 2500–3000 authored lines in 5 slices.

| Slice | Branch | Content |
|---|---|---|
| S1 | `feat/phase-1-s1-schema` | T1 |
| S2 | `feat/phase-1-s2-db-integration` | T2, T8 |
| S3 | `feat/phase-1-s3-availability` | T3, T4 |
| S4a | `feat/phase-1-s4a-tenant-barbers` | T5 (tenant, barbers) |
| S4b | `feat/phase-1-s4b-services` | T5 (services, per-barber offerings) |
| S5 | `feat/phase-1-s5-admin-schedules` | T6, T7, T9 |

## Tasks

| ID | Task | Route | Status |
|---|---|---|---|
| T1 | Drizzle schema for all tables + Zod schemas + SQL migration (`btree_gist`, `EXCLUDE USING gist` on `(professional_id, tstzrange(starts_at, ends_at))` for `pending_deposit`/`confirmed`, `CHECK ends_at > starts_at`) + schema unit tests | delegated (writer trigger) | [x] |
| T2 | Integration harness on local Docker Postgres (separate `test:integration` script, excluded from `pnpm test`); tests: overlap rejected with `23P01`, concurrent inserts let exactly one win, cancelled/completed do not block, adjacent slots allowed, cross-barber overlap allowed | delegated | [x] |
| T3 | Pure availability engine: weekly schedule (split shifts), exceptions (barber and whole shop), existing bookings and blocks, service duration per barber, 30-min step from tenant, min lead per barber, timezone conversion, day boundaries | delegated | [x] |
| T4 | "Any barber" availability: union of slots across barbers offering the service, with the candidate list per slot | delegated | [x] |
| T5 | Admin API: tenant bootstrap from Clerk org, barbers CRUD, services CRUD and per-barber duration/price, guarded by capabilities | delegated | [x] |
| T6 | Admin API: weekly schedules and exceptions (owner for all, barber for own) | delegated | [ ] |
| T7 | Docs: architecture (data model, time model, double-booking guarantee), ADR for the time model, CLAUDE.md updates in `packages/db` and `packages/api` | delegated | [ ] |
| T9 | Repository integration tests on Docker Postgres proving tenant scoping (another tenant's id is not found / not updated) for tenant, professional, service and offering repositories; export `@acme/db/testing` | delegated | [ ] |
| T8 | Versioned migrations workflow: `db:generate` (with `--custom` for SQL Drizzle cannot express), `db:migrate` tracked in `drizzle.__drizzle_migrations`, integration tests apply the same migrations, GitHub Actions job runs `db:migrate` against Supabase on push to `main` (direct URL in a repo secret, never in the Vercel build), `db:push` banned for shared databases | delegated | [x] |

## Acceptance criteria

- Postgres rejects an overlapping active booking for the same barber, including under concurrent inserts (integration test).
- The engine returns exactly the free slots for a barber and day, honoring every rule in T3, with tests per rule.
- Owner can manage every barber; a barber can manage only their own schedule (router + service tests).
- `pnpm format`, `lint`, `typecheck`, `test`, `build` pass; integration tests pass locally; CI green on every slice.

## Progress / evidence

- 2026-11-04: tracker branch `feat/phase-1` created from `main` (`1997426`).
- 2026-11-04: T8 added at the user's request (Fulbbo applies SQL migrations by hand; this project must not). Drizzle has no down migrations: a revert is a new forward migration.
- 2026-11-04 S1 / T1 done (`50bc35e`): 8 tables, Zod schemas, migrations `0000_base_schema` + `0001_booking_no_overlap`. RED 7 failed → GREEN 26 passed (`@acme/db`). format, lint, typecheck, test, build pass (writer). Parent spot check: db tests 26 passed; both migrations applied cleanly to a throwaway Postgres 17 container and `booking_no_overlap` exists. About 906 authored lines (generated snapshots and lockfile excluded), slightly over the 800 budget; tests and docs kept.

- 2026-11-04 S2 / T2 + T8 done (`7c6186b`, `36eedb2`): harness in `packages/db/src/testing/` applies the real migrations with `migrate()` on Docker Postgres 17 (port 5433, `pnpm db:test:up`), refuses non-localhost URLs (unit-tested). 10 integration tests pass. RED: modules missing → GREEN 10 passed. Parent mutation check: with `0001_booking_no_overlap` emptied, 4 tests fail (overlap, block, revive cancelled, 10-way concurrency) and the 6 allowed-case tests still pass, so the tests depend on the constraint. `db:push` removed; `db:generate`/`db:migrate` added; CI `integration` job (Postgres service) and `migrate` job (push to `main`, secret `SUPABASE_MIGRATIONS_URL` = Supabase Session pooler, warns and skips when unset). About 397 authored lines. The `migrate` job has not run on GitHub yet.

- 2026-11-04 S2 rewritten (`74c6cbe`): GitGuardian flagged the throwaway test DB password (`POSTGRES_PASSWORD: postgres`) as a generic secret. Test containers now use `POSTGRES_HOST_AUTH_METHOD: trust`; the two S2 commits were autosquashed and force-pushed. CI green, including the `integration` job on GitHub.
- 2026-11-04 S3 / T3 + T4 done (`1520868`, rebased onto rewritten S2): pure engine in `packages/api/src/modules/availability/domain/` using `@date-fns/tz` (`TZDate`). RED: modules missing → GREEN 37 engine tests (api total 55). Writer mutation checks: ignoring hold expiry fails 2, inclusive overlap fails 4, not skipping DST-gap times fails 1. DST: nonexistent wall-clock times skipped; repeated fall-back hour offered once (first occurrence). Any-barber candidates sorted by `professionalId`. format, lint, typecheck, test, build pass (writer); parent re-ran api tests (55) and typecheck after the rebase. 665 authored lines.

- 2026-11-04 S4 / T5 done in two commits, split into two PRs because the slice reached 1508 lines: S4a `753db8e` (tenant bootstrap, barbers, `@acme/db` schemas, `orgProcedure` puts `ctx.orgId` in context, `isUniqueViolation`; ~937 lines, over budget, tests and docs kept) and S4b `b033d31` (services, per-barber offerings; ~582 lines). RED: 6 missing modules (api) and 5 failing schema tests (db) → GREEN api 100, db 38. Parent re-ran `pnpm test` (pr-guard 9, db 38, api 100, nextjs 5) and checked every repository query filters by `tenantId`. Gap: tenant scoping is tested only with mocked repositories, so a repository that forgets the filter would pass; T9 added to S5 to close it with real-DB tests. Member-level reads use `manage_own_agenda`. Open: `professional.me` with no tenant returns `PRECONDITION_FAILED` rather than `null`.

## Next step

S5: schedules and exceptions API, docs, repository tenant-scoping integration tests (T6, T7, T9).
