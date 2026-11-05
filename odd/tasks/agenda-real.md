# Real agenda for independent barbers

## Objective

Turn `/agenda` from an onboarding + profile screen into the barber's working agenda, in vertical slices (DB -> API -> UI, each usable on its own). Scope is individual (`kind = individual`) accounts. Shop accounts are explicitly out: separate follow-up.

## Slice plan

| # | Slice | Status |
|---|---|---|
| 1 | Services: create, edit, deactivate/reactivate (`/agenda/servicios`) + shared agenda sub-nav | done |
| 2 | Weekly schedule + exceptions UI | pending |
| 3 | Day agenda: booking API (list by day, block, cancel) + day timeline + quick block | pending |
| 4 | Public booking `/{slug}` without deposit | pending |
| 5 | Deposit flow | pending |

## Constraints

- Spanish voseo copy, English code. Icons only from `@radix-ui/react-icons`, UI from `@acme/ui`; no new dependencies.
- Container/presentational split; no `as any` in production code.
- TDD strict, Vitest + Testing Library, Playwright e2e. Route: delegated writer (single writer, parent commits).

## Slice 1 — Services

The services API (`service.list|create|update|setActive`) already existed and is unchanged. The only shared-code change: service schema messages in `packages/db/src/schemas.ts` are now Spanish (the form shows them as-is, same convention as `OnboardSchema`).

| ID | Task | Status |
|---|---|---|
| T1 | Spanish service schema messages (name, duration, price incl. empty-number case) + schema test | [x] |
| T2 | `formatDuration` / `formatPrice` (ARS, whole pesos: the DB stores whole currency units, no scaling) | [x] |
| T3 | `AgendaNav` (aria-current, ready for Horarios / Agenda) shown on `/agenda` and `/agenda/servicios` | [x] |
| T4 | `ServiceList` (active first, "Inactivo" badge, empty state), `ServiceFormDialog` (RHF + zod, duration chips + numeric input), `ServicesContainer` (queries, mutations, toasts, invalidate, not-onboarded redirect) | [x] |
| T5 | `/agenda/servicios` page | [x] |
| T6 | e2e `services.spec.ts` (mobile + desktop, console-error guard) and `seedOnboardedBarber` helper | [x] |

## Verification

Results (2026-11-05):
- RED: schema test failed on the English message; the five new web test files failed to resolve their modules.
- Teeth: removing the active-first sort turns the list unit test and both service e2e runs red; restored.
- Tests: db 90, api 110, nextjs 69 (16 files) passing; `pnpm test:integration` db 30 + api 22 passing.
- e2e: `pnpm test:e2e` 7/7 passing, two runs in a row; console errors and page errors fail the specs.
- `pnpm lint`, `typecheck`, `format`, `build`: pass.
- Noted for later: stacked success toasts on mobile cover the bottom of the screen; deactivating has no confirmation (it is reversible and a toast explains it).
