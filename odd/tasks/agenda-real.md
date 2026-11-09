# Real agenda for independent barbers

## Objective

Turn `/agenda` from an onboarding + profile screen into the barber's working agenda, in vertical slices (DB -> API -> UI, each usable on its own). Scope is individual (`kind = individual`) accounts. Shop accounts are explicitly out: separate follow-up.

## Slice plan

| #   | Slice                                                                                                     | Status  |
| --- | --------------------------------------------------------------------------------------------------------- | ------- |
| 1   | Services: create, edit, deactivate/reactivate (`/agenda/servicios`) + shared agenda sub-nav               | done    |
| 2   | Weekly schedule + exceptions UI (`/agenda/horarios`)                                                      | done    |
| 3   | Day agenda: booking API (day, manual appointment, block, cancel) + day timeline + quick block (`/agenda`) | done    |
| 4   | Public booking `/{slug}` without deposit                                                                  | done    |
| 5   | Deposit flow                                                                                              | pending |

## Constraints

- Spanish voseo copy, English code. Icons only from `@radix-ui/react-icons`, UI from `@acme/ui`; no new dependencies.
- Container/presentational split; no `as any` in production code.
- TDD strict, Vitest + Testing Library, Playwright e2e. Route: delegated writer (single writer, parent commits).

## Slice 1 — Services

The services API (`service.list|create|update|setActive`) already existed and is unchanged. The only shared-code change: service schema messages in `packages/db/src/schemas.ts` are now Spanish (the form shows them as-is, same convention as `OnboardSchema`).

| ID  | Task                                                                                                                                                                                                               | Status |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| T1  | Spanish service schema messages (name, duration, price incl. empty-number case) + schema test                                                                                                                      | [x]    |
| T2  | `formatDuration` / `formatPrice` (ARS, whole pesos: the DB stores whole currency units, no scaling)                                                                                                                | [x]    |
| T3  | `AgendaNav` (aria-current, ready for Horarios / Agenda) shown on `/agenda` and `/agenda/servicios`                                                                                                                 | [x]    |
| T4  | `ServiceList` (active first, "Inactivo" badge, empty state), `ServiceFormDialog` (RHF + zod, duration chips + numeric input), `ServicesContainer` (queries, mutations, toasts, invalidate, not-onboarded redirect) | [x]    |
| T5  | `/agenda/servicios` page                                                                                                                                                                                           | [x]    |
| T6  | e2e `services.spec.ts` (mobile + desktop, console-error guard) and `seedOnboardedBarber` helper                                                                                                                    | [x]    |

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

| ID  | Task                                                                              | Status |
| --- | --------------------------------------------------------------------------------- | ------ |
| T1  | Spanish schedule schema messages + schema test                                    | [x]    |
| T2  | `lib/schedule-week.ts` (day order, mapping, validation, copy, suggestion) + tests | [x]    |
| T3  | `lib/schedule-exceptions.ts` (zone instants, build, format) + tests               | [x]    |
| T4  | `WeekEditor`, `ExceptionList`, `ExceptionFormDialog`, `ScheduleContainer` + tests | [x]    |
| T5  | `/agenda/horarios` page + "Horarios" in `AgendaNav`                               | [x]    |
| T6  | e2e `schedule.spec.ts` (mobile + desktop, console-error guard, screenshots)       | [x]    |

### Verification (2026-11-05)

- RED: schema test failed on the English messages (3 failures); the lib test files failed to resolve their modules before the implementation.
- Teeth: removing the overlap check in `validateWeek` turned 2 unit tests red and both schedule e2e runs red; restored.
- Tests: db 93, api 110, nextjs 121 (21 files) passing; `pnpm test:integration` db 30 + api 22 passing.
- e2e: `pnpm test:e2e` 10/10 passing, two runs in a row; console errors and page errors fail the specs.
- `pnpm lint`, `typecheck`, `format`, `build`: pass.
- Noted for later: the sticky app header overlaps full-page screenshots on mobile (cosmetic, tests only).

## Slice 3 — Booking API + day agenda (`/agenda`)

New `booking` module (`day`, `createBlock`, `createAppointment`, `cancel`; all `professionalProcedure`, scoped by account AND barber). `/agenda` is now the day view and the barber's home; the profile summary moved to `/agenda/perfil`; the sub-nav is Agenda · Servicios · Horarios · Perfil. Details of the API: `packages/api/CLAUDE.md` ("Booking module").

Decisions:

- Blocks are `Booking kind=block`. They need a label, and the table had no free-text column, so migration `0003_booking_note.sql` adds `booking.note` (nullable) instead of abusing `client_name`.
- Creating outside the open hours is allowed for the barber (squeezing someone in); the UI shows a soft warning, only a real overlap is refused (23P01 -> `CONFLICT` "Ese horario ya está ocupado", via the new `exclusionViolation` helper).
- Expired `pending_deposit` holds are cancelled lazily, in the SAME transaction right before the insert (ADR 0004), and are hidden from `booking.day`. No cron.
- Cancel semantics: already cancelled = no-op returning the row; `completed` / `no_show` = `BAD_REQUEST`; another barber's id = `NOT_FOUND`. `cancelledBy = professional`.
- `booking.day` returns an explicit public shape (never `accessToken` or deposit fields). Open ranges are computed on the server from the weekly shifts minus exceptions, so slices 4/5 can reuse them.
- Timeline: the axis is real elapsed minutes since the local midnight (a DST day is a 23 h or 25 h axis); hour labels come from the wall clock and skip an hour that does not exist. The visible rows run from the first opening minus 1 h to the last close plus 1 h, widened to show any booking outside the hours, 08:00-21:00 on a closed day. The web `dayBounds` steps forward past a DST gap at midnight so it matches the server (`@date-fns/tz`).
- Every step of the grid is a real `<button>` ("Agregar a las 10:00"): keyboard and test friendly. A booking card sits above the slots, so tapping an occupied spot opens the booking. The conflict path is exercised by editing the start time inside the dialog.
- The date lives in `?fecha=YYYY-MM-DD` (invalid -> today); "today" and the "now" line use the ACCOUNT zone and refresh every minute. `useSearchParams` needs the Suspense boundary added in `page.tsx`.
- No new dependency; no new `packages/ui` primitive (tabs are plain `role="tab"` buttons, the service picker a radio group).
- Known limits: the dev tRPC logger prints the expected "slot taken" rejection as a console error (the e2e guard ignores exactly that message); slots align to the local midnight in elapsed minutes, so on a DST day after the change a 45-minute step would be one hour off (30/15/60 are fine).

| ID  | Task                                                                                                                                                           | Status |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| T1  | Spanish booking schemas (`BookingDaySchema`, `CreateBlockSchema`, `CreateAppointmentSchema`, `CancelBookingSchema`) + `booking.note` column and migration 0003 | [x]    |
| T2  | `exclusionViolation` in `lib/pg-errors.ts` + test                                                                                                              | [x]    |
| T3  | `modules/booking` repository, service, router (registered in `root.ts`) + service, router and integration tests                                                | [x]    |
| T4  | `lib/agenda-day.ts` (window, layout, slots, now line, snapping, labels, wa.me) + tests                                                                         | [x]    |
| T5  | `DayHeader`, `DayTimeline`, `CreateDialog`, `BookingDialog`, `DayAgendaContainer` + tests                                                                      | [x]    |
| T6  | `/agenda` = day view, `/agenda/perfil` (`ProfileContainer`), nav rename Inicio -> Agenda + Perfil                                                              | [x]    |
| T7  | e2e `agenda-day.spec.ts` (mobile + desktop), `seedService` / `seedWeeklySchedule` helpers, other specs updated for the nav rename                              | [x]    |

### Verification (2026-11-05)

- RED: schema tests failed before the schemas existed (5 failures); `pg-errors` test failed on the missing helper (2); the booking service test and `lib/agenda-day` test failed to resolve their modules. NOT run red first: the booking repository integration tests, the router test and the web component/container tests (components were written before their tests; behaviour is covered and mutation-checked below).
- Teeth: dropping the `professionalId` filter from the repository `owned` helper turned 3 integration tests red; removing the `status <> cancelled` filter from `listBookings` turned the mobile e2e red; restored.
- Tests: db 98, api 135 (16 files), nextjs 176 (27 files) passing; `pnpm test:integration` db 30 + api 37 passing.
- e2e: `pnpm test:e2e` 14/14 passing, two runs in a row; console and page errors fail the specs.
- `pnpm lint`, `typecheck`, `format`, `build`: pass.
- Noted for later: stacked success toasts and the Next dev "Issue" badge cover the bottom of the screen in mobile screenshots (cosmetic); a block "resto del día" runs to local midnight.

## Slice 4 — Public booking (`/{slug}`, `/reserva/{token}`)

The first unauthenticated surface. New `public-booking` module (`profile`, `slots`, `create`, `get`, `cancel`, all `publicProcedure`; details in `packages/api/CLAUDE.md`, "Public booking module"). Web: `/{slug}` (barber header + service -> day -> time -> name/WhatsApp flow + confirmation), `/reserva/{token}` (the client's own booking, cancel with inline confirmation), and "Copiar link" / "Ver mi página" in `/agenda/perfil`.

Decisions (security-relevant ones marked):

- **Status rule**: `initialState()` in the public service is the single place that decides how a booking starts; today always `confirmed`, no hold. Slice 5 returns `pending_deposit` + `holdExpiresAt` there when the barber has a deposit.
- **Server re-validation (security)**: `create` never trusts the client's slot. It recomputes the day's free starts with the same engine and data as `slots` and refuses a start that is not in the list (`CONFLICT`), then Postgres still decides overlaps (`booking_no_overlap`, 23P01 -> `CONFLICT`). No select-then-insert pre-check beyond that.
- **Token (security)**: `accessToken` = 32 random bytes (`crypto.randomBytes`), base64url, 43 chars, unique column. It is the only credential of a client. `get`/`cancel` look up by token only and return a view of that single booking (no token, no phone, no ids, no deposit fields). A block never has a token, so it can never be reached. `/reserva/*` is `noindex` and `referrer: no-referrer`, so the token does not leak through search engines or the Referer header. Unknown token = `NOT_FOUND`. Tokens are not rate limited (43 chars of entropy are not guessable).
- **What is public (security)**: `profile` returns an explicit shape (name, slug, photo, bio, WhatsApp, location, timezone, active services). The barber's WhatsApp is public on purpose (it is the client-to-barber channel). No account/professional ids, no settings (slot step, lead, deposit, Clerk ids). Unknown and inactive barber give the same `NOT_FOUND`; unknown, foreign and inactive service give the same `NOT_FOUND`.
- **Middleware allow-list (security)**: `isPublicBookingPath` (`lib/public-routes.ts`) opens exactly `/{slug}` (a single segment that passes `slugProblem`: format AND not reserved) and `/reserva/{token}`. Anything with an uppercase letter, encoding, spaces or more segments stays behind the login. `reserva` is now a reserved slug. A unit test scans the top-level directories of `src/app` and fails when a new route is neither reserved nor deliberately public, so a future private route cannot silently become a barber page. The middleware imports the new `@acme/db/onboarding-rules` subpath instead of the `@acme/db` barrel (keeps the schema out of the edge bundle). `/agenda*` and `/api` are unchanged (`/api/trpc` is public as before; tRPC enforces auth per procedure).
- **Cancel cutoff**: the client can cancel until the appointment starts. `minLeadMinutes` only limits NEW bookings; a notice window (and a forfeited deposit) is a slice 5 question.
- **Phone limit (anti-abuse, no infrastructure)**: one normalized phone may hold at most 2 future active bookings per barber (`BAD_REQUEST`). The count and the insert run in one transaction serialized per (barber, phone) by an advisory lock, so parallel requests cannot overshoot. Known limits: no per-IP rate limit, and a visitor can use another phone. Add an edge rate limit when real abuse shows up.
- **Dates**: bookable window is today .. today + 60 days in the ACCOUNT zone (the page shows 14 day chips). `today` is computed on the server and passed to the client, so the first render matches the SSR; every time shown is in the barber's zone with `Intl`, never the browser's.
- **`createdBy`**: `null` = created by the client from the public page (the column holds a Clerk user id for staff-made rows).
- Reuse: the public repository composes the booking repository (`listWeekly`, `listExceptions`, `listBookings`, `findService`, `insertBooking`), so hold expiry and the overlap rule are the same code as the barber's.
- Not built (slice 5): deposit, hold, transfer proof UI, notifications to the barber.

| ID  | Task                                                                                                                                                                                                            | Status |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| T1  | Public schemas (`PublicProfileSchema`, `PublicSlotsSchema`, `PublicCreateBookingSchema` with the shared WhatsApp rule, `PublicBookingTokenSchema`), reserved slug `reserva`, `@acme/db/onboarding-rules` export | [x]    |
| T2  | `modules/public-booking` service, repository, router (registered in `root.ts`) + service, router and integration tests                                                                                          | [x]    |
| T3  | `lib/public-booking-days.ts`, `lib/public-booking-links.ts`, `lib/public-routes.ts` + tests                                                                                                                     | [x]    |
| T4  | Middleware allow-list + reserved-routes guard test                                                                                                                                                              | [x]    |
| T5  | `/{slug}` (header, pickers, client form, confirmation, `BookingFlow`, not-found, metadata) + tests                                                                                                              | [x]    |
| T6  | `/reserva/{token}` (view, container, noindex page) + tests                                                                                                                                                      | [x]    |
| T7  | `/agenda/perfil`: `PublicLinkActions` (Copiar link, Ver mi página) + test                                                                                                                                       | [x]    |
| T8  | e2e `public-booking.spec.ts` (mobile + desktop), `seedProfileDetails` / `seedBlock` helpers                                                                                                                     | [x]    |

### Verification (2026-11-05)

- RED first: the db schema tests (4 failures before the schemas), the public service test (module missing), the `lib/public-booking-*` tests (module missing), `public-routes` test (module missing), `public-link-actions` test (module missing). NOT run red first: the public router test, the repository integration tests (written after the implementation, mutation-checked below), the web component/container tests (`booking-flow`, `reservation-container`) and the e2e spec.
- Teeth: removing the server-side slot re-validation turned the service unit test and the integration test red; passing no bookings to the engine turned the mobile e2e "blocked slot is not offered" red; restored.
- Tests: db 102, api 157 (18 files), nextjs 204 (33 files) passing; `pnpm test:integration` db 30 + api 54 passing.
- `pnpm lint`, `typecheck`, `format`, `build`: pass.
- e2e: `pnpm test:e2e` 21/21 passing (14 existing + 7 new), two runs in a row; console and page errors fail the specs (the expected "Ese horario ..." tRPC log line and, in the routes spec only, the provoked 404s and Clerk's CSP note are ignored).
- Noted for later: the Next dev "Issue" badge and the sticky header overlap full-page screenshots (cosmetic); the root layout navbar ("Turnos" brand) also shows on the public pages; the confirmation tells the client to save the private link (no email/SMS yet, so a lost link means asking the barber).

## After slice 4: WhatsApp reminder (v1 reminders)

Deposit (slice 5) is on hold: barbers do not charge a deposit yet. The roadmap's v1 reminder is a "Recordar por WhatsApp" button in the booking dialog (`booking-dialog.tsx`): a `wa.me` link to the client with the text already written (`reminderMessage` in `lib/agenda-day.ts`, day and time in the account zone), sent from the barber's own WhatsApp. No infrastructure, no stored state. Shown only for an appointment with a client phone, a name and a service; never for a block. Automatic reminders (Twilio + QStash) stay for later.
