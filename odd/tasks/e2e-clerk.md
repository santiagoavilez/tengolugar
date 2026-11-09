# E2E — Playwright + Clerk sign-in

## Objective

An agent (and CI later) can sign into the app as a real Clerk test user and drive pages with Playwright.

## Scope

- In: Playwright + `@clerk/testing` in `apps/nextjs`, dedicated port (3100), separate e2e database on the test Postgres, global setup (DB + Clerk user), sign-in and data-reset helpers, one smoke spec, scripts, docs.
- Out: product/UI changes, CI wiring, more specs.

## Constraints

- Never use production Clerk keys (setup fails fast unless `sk_test_`/`pk_test_`); never read `.env`.
- Never touch the dev DB; specs only delete rows of the e2e user's account.

## Tasks

| ID  | Task                                                                                                    | Route            | Status |
| --- | ------------------------------------------------------------------------------------------------------- | ---------------- | ------ |
| T1  | devDeps, `playwright.config.ts`, `e2e/` setup + helpers, scripts, gitignore, eslint override for `e2e/` | delegated writer | [x]    |
| T2  | Smoke spec: signed out `/agenda` -> `/sign-in`; signed in, reset data -> "Creá tu cuenta"               | delegated writer | [x]    |
| T3  | Docs: `apps/nextjs/e2e/README.md`, README "E2E" section                                                 | delegated writer | [x]    |

## Verification

- `pnpm --filter @acme/nextjs test:e2e`: 2 passed.
- Can fail: asserting "Tu agenda" instead made the signed-in test fail (element not found); restored.
- `pnpm --filter @acme/nextjs test`: 40 passed, e2e specs not picked up.
- `typecheck`, `lint`: clean.
