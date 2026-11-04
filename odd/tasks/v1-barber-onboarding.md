# V1 — Barber signs in and creates their account (vertical slice)

## Objective

A barber opens the app locally, signs in with Google, creates their individual account (name, public link, timezone, location) and sees their profile. Everything runs against a local Postgres; nothing touches Supabase.

## Why

User rule (2026-11-04): work in thin vertical slices that go DB → API → UI and can be tried end to end locally before production. Phase 1 delivered schema, engine and API without any screen, so there was nothing to try.

## Scope

- In: local dev database (Docker, persistent, separate from the test DB), `db:migrate` loading `.env`, a one-command way to run the app against the local DB, `/agenda` page with the onboarding form (when the user has no account) or the profile summary (when they do), local run docs, the vertical-slice rule in the root `CLAUDE.md`.
- Out: editing the profile, services, schedule and exceptions screens (next slices), public booking, any Supabase change.

## Constraints

- Reuse the existing tRPC procedures `account.me` and `account.onboard`; the API is already tested.
- UI copy in Spanish with voseo, matching the existing home page; code and docs in English.
- Never read or rewrite `.env`; the local DB URL is injected by the dev script.
- TDD strict with Vitest (component tests with Testing Library).
- Every PR documented and tested (`pr-guard`).

## Tasks

| ID | Task | Route | Status |
|---|---|---|---|
| T1 | Local dev DB: `docker-compose.dev.yml` (Postgres 17, port 5434, named volume), `db:dev:up` / `db:dev:down`, `db:migrate` with `with-env`, `dev:local` that migrates and starts Next against the local DB without editing `.env` | delegated | [ ] |
| T2 | `/agenda`: signed-in page; no account → onboarding form calling `account.onboard` (Spanish errors shown, e.g. link taken); account → profile summary with the public link `/{slug}` and location | delegated | [ ] |
| T3 | Tests (form validation, conflict error, summary rendering) and docs: "Run locally" in `README.md`, vertical-slice rule in root `CLAUDE.md` | delegated | [ ] |
| T4 | Parent check: app boots with `dev:local`, `/agenda` redirects to sign-in when signed out, the page compiles; user tries the Google flow | parent | [ ] |

## Acceptance criteria

- `pnpm dev:local` starts the app against the local DB with migrations applied.
- Signed out, `/agenda` sends you to sign-in; signed in without an account, you see the form; after submitting, you see your profile; a taken link shows a clear Spanish error.
- `pnpm format`, `lint`, `typecheck`, `test`, `build`, `test:integration` pass.

## Next slices (vertical, each tried locally first)

1. V2 — Edit profile and location (change of shop).
2. V3 — Services: create, edit, deactivate.
3. V4 — Weekly schedule.
4. V5 — Exceptions and quick blocks.
5. V6 — Public page `/{slug}` showing free slots (read-only).
6. V7 — Client books without deposit.
7. V8 — Deposit flow.

## Progress / evidence

- 2026-11-04: branch `feat/v1-barber-onboarding` from `feat/phase-1-r3-schedules`.

## Next step

T1–T3 via one writer.
