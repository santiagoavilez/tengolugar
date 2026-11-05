# Real agenda for independent barbers

## Objective

Turn `/agenda` from an onboarding + profile screen into the barber's working agenda, in vertical slices (DB -> API -> UI, each usable on its own). Scope is individual (`kind = individual`) accounts. Shop accounts are explicitly out: separate follow-up.

## Slice plan

| # | Slice | Status |
|---|---|---|
| 1 | Services: create, edit, deactivate/reactivate (`/agenda/servicios`) + shared agenda sub-nav | done |
| 2 | Weekly schedule + exceptions UI (`/agenda/horarios`) | done |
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

## Slice 2 — Weekly schedule + exceptions (`/agenda/horarios`)

The schedule API (`schedule.getWeekly|setWeekly|listExceptions|createException|deleteException`) already existed and is unchanged. Only shared-code change: the three schedule schema refinement messages in `packages/db/src/schemas.ts` are now Spanish (weekly end-after-start, exception end-after-start, list range), with a schema test.

Decisions:
- Week is shown Monday first, Sunday last; the form is keyed by JS `dayOfWeek` (0 = Sunday), so the API payload needs no remapping. A closed day has no ranges; removing the last range closes the day.
- "Copiar el lunes a martes–viernes" copies Monday's ranges to Tue-Fri only (Saturday is often different, Sunday closed). The suggested week (lun-sáb 09:00–13:00 + 16:00–20:00) only fills the form; Guardar is still required.
- Time zone: `@date-fns/tz` is NOT a dependency of `apps/nextjs` (only of `packages/api`), so instants are built and formatted with `Intl` in `lib/schedule-exceptions.ts` (no new dependency). Everything takes the account zone explicitly; tests run with `TZ` set to Tokyo/New York and still produce Buenos Aires (UTC-3) instants; Santiago DST is covered.
- Vacation end date is inclusive (`endsAt` = next day 00:00 in the account zone); day off is the whole local day; break is date + times. Listing window: today (account zone) + 90 days.
- Deleting an exception asks for inline confirmation ("Sí, eliminar" / "No"), no native `confirm`.
- Known limit: a saved shift ending at 24:00 (minute 1440) cannot be rendered in `<input type="time">`; the UI never produces one.

| ID | Task | Status |
|---|---|---|
| T1 | Spanish schedule schema messages + schema test | [x] |
| T2 | `lib/schedule-week.ts` (day order, mapping, validation, copy, suggestion) + tests | [x] |
| T3 | `lib/schedule-exceptions.ts` (zone instants, build, format) + tests | [x] |
| T4 | `WeekEditor`, `ExceptionList`, `ExceptionFormDialog`, `ScheduleContainer` + tests | [x] |
| T5 | `/agenda/horarios` page + "Horarios" in `AgendaNav` | [x] |
| T6 | e2e `schedule.spec.ts` (mobile + desktop, console-error guard, screenshots) | [x] |

### Verification (2026-11-05)
- RED: schema test failed on the English messages (3 failures); the lib test files failed to resolve their modules before the implementation.
- Teeth: removing the overlap check in `validateWeek` turned 2 unit tests red and both schedule e2e runs red; restored.
- Tests: db 93, api 110, nextjs 121 (21 files) passing; `pnpm test:integration` db 30 + api 22 passing.
- e2e: `pnpm test:e2e` 10/10 passing, two runs in a row; console errors and page errors fail the specs.
- `pnpm lint`, `typecheck`, `format`, `build`: pass.
- Noted for later: the sticky app header overlaps full-page screenshots on mobile (cosmetic, tests only).
