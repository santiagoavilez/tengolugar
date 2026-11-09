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

| ID  | Task                                                                                                                                                                                                                            | Route     | Status |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------ |
| T1  | Local dev DB: `docker-compose.dev.yml` (Postgres 17, port 5434, named volume), `db:dev:up` / `db:dev:down`, `db:migrate` with `with-env`, `dev:local` that migrates and starts Next against the local DB without editing `.env` | delegated |        | [x]                                                    |
| T2  | `/agenda`: signed-in page; no account → onboarding form calling `account.onboard` (Spanish errors shown, e.g. link taken); account → profile summary with the public link `/{slug}` and location                                | delegated |        | [x]                                                    |
| T3  | Tests (form validation, conflict error, summary rendering) and docs: "Run locally" in `README.md`, vertical-slice rule in root `CLAUDE.md`                                                                                      | delegated |        | [x]                                                    |
| T4  | Parent check: app boots with `dev:local`, `/agenda` redirects to sign-in when signed out, the page compiles; user tries the Google flow                                                                                         | parent    |        | [~] boot/redirect checked; Google flow pending on user |

### Round 2 — polished onboarding (user feedback after trying V1, 2026-11-04)

| ID  | Task                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Route     | Status |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ------ |
| T5  | Schema (additive migration `0002`): `Professional.photoPublicId`, `Professional.bio`; onboarding input: WhatsApp required (Argentine mobile, normalized for `wa.me`), address required, shop name optional (barbers may work from home), timezone removed from the form (accounts default to `America/Argentina/Buenos_Aires`), photo required, bio optional; reserved slugs that collide with app routes (`agenda`, `sign-in`, `api`, `offline`, …) | delegated |        | [x] |
| T6  | `account.checkSlug` (debounced from the form): format, reserved words and uniqueness; slug auto-generated from the name (accents stripped) until the barber edits it (e.g. Manuel → `manuel`, edited to `ciro`); unavailable → toast error + React Hook Form field error                                                                                                                                                                             | delegated |        | [x] |
| T7  | Photo upload to Cloudinary (new account, separate from Fulbbo): server-signed direct upload from the browser into `{CLOUDINARY_FOLDER}/professionals/{clerkUserId}/…`; the server rejects a `photoPublicId` outside the caller's prefix; served with face-centred crop, `f_auto`, `q_auto`; local dev uses the `dev` folder                                                                                                                          | delegated |        | [x] |
| T8  | Polished onboarding UI with React Hook Form + zod resolver: photo first (large preview), name, link with live availability, WhatsApp, address, optional shop name, optional bio; mobile-first; profile summary shows photo and bio                                                                                                                                                                                                                   | delegated |        | [x] |
| T9  | Docs: Cloudinary setup and env vars in `README.md`, Clerk "Membership optional" (replaces the stale "Organizations enabled, membership limit >= 9" line), `.env.example` placeholders                                                                                                                                                                                                                                                                | delegated |        | [x] |

### Round 3 — multi-step onboarding and code principles (user request, 2026-11-04)

| ID  | Task                                                                                                                                                                                                                                                                                | Route                 | Status |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------ |
| T10 | Multi-step onboarding: step 1 photo + name + link, step 2 WhatsApp + address + optional shop name, step 3 optional bio + review and submit; one form instance across steps, per-step validation, declarative step config so a new field is added to the schema and to one step only | delegated             |        | [x]                                    |
| T11 | Code principles in the root `CLAUDE.md`: concrete SOLID, KISS, YAGNI and DRY rules for this codebase (what each means here, with examples), applied to the onboarding code                                                                                                          | delegated             |        | [x]                                    |
| T12 | Read-only audit of the whole repo against those principles; findings ranked, fixes proposed to the user before any change                                                                                                                                                           | delegated (read-only) |        | [x] report delivered; fixes await user |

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

- 2026-11-04 T1–T3 done (`bf7c40c`, `da12d73`, `8d8eee6`, `55f101a`): `docker-compose.dev.yml` (project `turno-barberia-dev`, port 5434, named volume, trust auth), `db:dev:up/down`, `db:migrate` via `with-env`, `pnpm dev:local` (`scripts/dev-local.mjs`). dotenv-cli does not override variables already set, proven against a fake `.env`, so the inline local URL wins. `/agenda` uses a container for the data and presentational components for the onboarding form and the profile summary, and the form validates with the same Zod schema as the API. `account.router.ts` uses `satisfies` instead of a `TRPCRouterRecord` annotation that erased procedure types for the client; `service`, `schedule` and `health` routers need the same change when a screen uses them. RED: 3 agenda test files missing components → GREEN 10 tests. Writer: format, lint, typecheck, test (nextjs 15), build, integration (27 + 21) pass.
- 2026-11-04 T4 parent check: `pnpm dev:local` migrated the dev DB and Next was ready. The local DB has the 6 tables and 2 rows in `drizzle.__drizzle_migrations`, so nothing went to Supabase. Home returned 200. `/agenda` with a browser-style request returned 307 to the Clerk handshake. Plain curl gets 404 from Clerk for non-browser requests. The Google sign-in flow and the phone layout are still to be tried by the user.

- 2026-11-04 User tried V1: Clerk forced organization creation (instance default "Membership required"; fixed in the Clerk dashboard with "Membership optional", no code change). User asked for a polished onboarding (round 2: T5–T9). Photo storage: Cloudinary, new account (user choice).

- 2026-11-04 Round 2 (T5–T9) done (`381ff00`, `411b1ce`, `009f123`, `dd8170e`, `570c8e7`, `6985c26`).
  - Migration `0002_professional_photo_bio` is additive.
  - `OnboardSchema` validates with Spanish messages, and WhatsApp numbers are normalized to `549` plus 10 digits.
  - Reserved slugs are rejected in the service.
  - `account.checkSlug` runs from a debounced hook.
  - Photos use a Cloudinary signed upload (`public_id` and `asset_folder` under `{folder}/professionals/{clerkUserId}`, allowed formats signed, 5 MB checked client-side), with a prefix check on onboard and a face-crop delivery URL.
  - The onboarding form uses React Hook Form, with the photo first. `Textarea` was added to `@acme/ui`.
  - Docs cover Cloudinary setup and the Clerk "Membership optional" setting.
  - TDD: RED-then-GREEN for rules, schemas, service/router, debounce, URL builder, PhotoUpload, form, summary and the asset_folder signature. Some UI and doc units were written alongside their tests.
  - Writer verification: format, lint, typecheck, test (db 88, api 111, nextjs 28), build and integration (27 + 22) pass. The dev DB has the new columns, home returns 200, and `/agenda` redirects with 307 to Clerk. Parent re-ran `pnpm test`.
  - Not verified: a real Cloudinary upload (no keys yet) and the screen in a real browser. Accounts created before round 2 have no photo or WhatsApp until V2 adds profile editing.

- 2026-11-04 Round 3 done (`c7f98bf`, `76599d0`, `ee2d10a`):
  - Generic `useMultiStepForm({ steps, validate })`, with 6 tests.
  - Declarative `ONBOARDING_STEPS`: profile (photo, name, slug), contact (WhatsApp, address, shop name) and about (bio, plus a review). One React Hook Form instance validates per step with `trigger`.
  - A server `CONFLICT` returns the user to step 1.
  - "Code principles" section added to the root `CLAUDE.md`, with pointers in the package docs.
  - Writer checks: format, lint, typecheck, test (db 88, api 111, nextjs 40), build and integration (27 + 22) pass.
  - Parent mutation check: with `bio` removed from the steps, "assigns every schema field to exactly one step" fails, and it passes once restored.
  - Not verified: the flow in a real browser.
- 2026-11-04 T12 audit (read-only, excluding `app/agenda`): layering is sound.
  - Fix now: (1) the `TRPCRouterRecord` annotation erases types in the schedule, service and health routers; (2) the slug regex and max length are duplicated and inconsistent (100 vs 40); (3) unused schemas; (4) dead `if (!row)` branches after inserts; (5) duplicated router-test setup across 3 modules.
  - Fix when touched: Cloudinary wiring in `account.router`, a shared `notFound`, a scope object instead of loose ids, splitting `onboard`, the hardcoded table list in `truncateAll`, and the `DEFAULT_TIMEZONE` literal repeated 3 times.

## Next step

The user tries the 3-step onboarding locally. Then, with the user's approval, a small PR with the five "fix now" audit items. Then V2.
