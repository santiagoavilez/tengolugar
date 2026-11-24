# Public week availability

Objective: on the public page `/{slug}`, a client sees a whole week of free times at once instead of going day by day (full days are common for appointment-only professionals such as manicurists).
Branch: `feat/public-week-availability`. Delivery: one PR to main. Test runner: Vitest (`pnpm test`, `pnpm test:integration` with `pnpm db:test:up`), Playwright e2e (`apps/nextjs/e2e`).

## Specs

- S1. New public query `publicBooking.weekSlots` with input `{ slug, serviceId, weekStart }` (`weekStart` = a Monday, `YYYY-MM-DD`, schema in `@acme/db` next to `PublicSlotsSchema`). It returns the 7 days Monday..Sunday of that week in the account timezone, each `{ date, status, slots }`:
  - `status: "closed"` when the professional has no weekly shift on that weekday → UI "No atiende".
  - `status: "full"` when there is a shift but no free slot (bookings, exceptions or min lead time) → UI "Sin turnos".
  - `status: "open"` with the free slots (same shape and rules as `publicBooking.slots`).
  - Days before today or after the booking horizon (`MAX_DAYS_AHEAD` = 60) → `status: "unavailable"`, no slots → UI greyed, no label needed.
  - A `weekStart` that is not a Monday, or a week entirely outside [this week, horizon], is a `BAD_REQUEST` with a Spanish message.
- S2. The server reuses the existing per-day logic (`freeSlots` in `public-booking.service.ts`, `computeProfessionalSlots`); no second availability algorithm. The rules for one day are identical to `publicBooking.slots` for that day (test asserts it).
- S3. On `/{slug}` the booking flow shows, after the service is chosen, a week grid instead of the day chips + slot grid:
  - Header "Semana del 14 al 20 de diciembre" (month name once when both days share it, "Semana del 29 de diciembre al 4 de enero" otherwise) with previous/next arrow buttons (accessible names "Semana anterior" / "Semana siguiente"). Previous is disabled on the current week; next is disabled when the next week starts after the horizon.
  - One column per day: weekday + day ("Lun 14"), then its free times as buttons, or the "No atiende" / "Sin turnos" label.
  - Tapping a free time selects it and continues the existing flow (client form, confirmation) exactly as picking a time does today.
  - It opens on the week of today. A `preselect` (waitlist notice link) opens on the week of that date and preselects that time when it is still free, as today.
  - Phone width (360 px): no horizontal scroll of the page; if 7 columns do not fit, only the grid scrolls horizontally inside its container. Times are at least 44 px tall tap targets.
  - Loading shows a skeleton of the grid; an error shows "No pudimos cargar los horarios. Probá de nuevo en un rato." with the existing error style.
- S4. Unchanged: reschedule (`/reserva/{token}`, `ReschedulePanel` keeps `DayPicker`/`SlotGrid`), `publicBooking.slots` (still used by reschedule), the booking mutation and its validations, the agenda panel. Remove `DayPicker`/`SlotGrid`/`bookingDays` only if nothing uses them anymore.
- S5. All times and days in the ACCOUNT timezone (never the browser's), as the rest of the public page. Copy in neutral Spanish (Argentina) and trade-neutral ("profesional", "turno"), no "barbero".
- S6. Docs: `docs/features/public-booking.md` and the `/{slug}` bullets in `apps/nextjs/CLAUDE.md` describe the week grid and the new query; `packages/api` docs if they list public procedures.

## Test discipline

- Strict TDD: write each test, see it fail, then implement.
- Service test (unit, injected `now`): closed / full / open / unavailable days, a week crossing the horizon, non-Monday rejected, one day equal to `slots` for that day.
- Router test for `weekSlots` input validation.
- Component test for the week grid (labels, disabled arrows, selecting a time calls back, header month wording).
- Update the e2e specs that pick a day + time on the public page (`public-booking.spec.ts`, `waitlist.spec.ts`, others that use the public picker) to the week grid; keep reschedule e2e untouched.
- Dates: follow root `CLAUDE.md` "Dates in tests": relative to today (`addDays(todayIn(...))`) or injected `now`, never a literal date mixed with the real clock.

## Checks (all must pass before reporting)

`pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build` (run with `--force` where turbo caches), `TZ=UTC TEST_SHIFT_DAYS=1 pnpm test`, `TZ=UTC TEST_SHIFT_DAYS=365 pnpm test`, `pnpm test:integration` (with `pnpm db:test:up`), the e2e suite, `pnpm --filter @acme/pr-guard check main`.

## Tasks

| ID  | Specs          | Route                           | Status  |
| --- | -------------- | ------------------------------- | ------- |
| T1  | S1, S2, S5     | delegated (Codex, user request) | pending |
| T2  | S3, S4, S5, S6 | delegated (Codex, user request) | pending |

## Log

- L1 (2026-11-24, user): "Arranca con la vista semanal de disponibilidad, delegale a codex la implementación". Context: screenshot of a week grid (turnosmedicosonline) and "cuando hay días en los que todo está ocupado es molesto ir día por día viendo qué horario hay disponibles. Eso pasaría mucho con la manicuras."
- L2 (2026-11-24): decided to show free times only (no struck-through taken times), Monday-start weeks, labels "No atiende" / "Sin turnos".
- L3 (2026-11-24): Codex was killed for low memory, then blocked by its Windows sandbox (`spawn EPERM`, no Docker); user chose "Implementarlo tu". Implemented inline with TDD.
- L4 (2026-11-24): checks: format OK, lint OK (3 pre-existing warnings in untouched files), typecheck OK, unit tests OK, TZ=UTC TEST_SHIFT_DAYS=1 and 365 OK, build OK, integration 3+18 files OK, e2e 39 passed, pr-guard OK. Mobile screenshot at 390 px: seven columns fit, no horizontal scroll.
