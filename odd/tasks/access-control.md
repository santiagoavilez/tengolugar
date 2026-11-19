# ACCESS — Per-account access control + /admin panel (MVP)

Objective: enable and disable paying accounts by hand (cash/transfer, no billing). Access lives on `Account`, so it works for `individual` barbers now and `shop` accounts later.
Branch: `feat/access-control`. Delivery: single PR into `main` (user's request). Runner: Vitest (`pnpm test`, `pnpm test:integration` with `pnpm db:test:up`).

## Specs

- S1. Schema on `Account`: "`accessStatus`: 'trial' | 'active' | 'suspended' (default 'trial')", "`accessUntil`: timestamp not null", "Al crear la fila: `accessUntil = now + 30 días`.", "Migración: a las filas que ya existen, `accessUntil = now + 30 días`."
- S2. Pure helper "`getAccessState(entity, now)` → `{ state: 'ok' | 'expiring' | 'grace' | 'expired', daysLeft }`". "'expiring': faltan 5 días o menos. 'grace': hasta 3 días después de `accessUntil`. 'expired': pasada la gracia." "`suspended` → siempre 'expired'."
- S3. Panel enforcement, server side: in 'expired', panel mutations are refused with a typed `ACCESS_EXPIRED` error; "Las queries siguen andando: el panel queda en solo lectura y el barbero no pierde sus datos." The rule is one function over the `Account` (`assertAccess`), reused by the future shop procedure (user, 2026-11-17).
  - Blocked: `booking.createBlock/createAppointment/markAttendance/markReminderSent`, `schedule.setWeekly/createException/deleteException`, `service.create/update/setActive`, `account.updateProfile/updateSettings/editProfile/updatePhoto`, `gallery.signUpload/add/remove`, `clients.saveNote`, `waitlist.markNotified`, `push.subscribe`.
  - Allowed: every query, `booking.cancel`, `notification.markRead/markAllRead`, `push.unsubscribe`, `account.onboard`, `account.signPhotoUpload` (protectedProcedure: onboarding needs it before an account exists; attaching the photo is blocked).
- S5b (user, 2026-11-17): "la 4 que no se avise en una cuenta vencida, que no se le diga al cliente que se libero un lugar que no puede reservar." `waitlist.onSlotFreed` sends nothing for an expired account.
- S4. Public booking: "con 'expired', no se pueden crear turnos nuevos." "Los turnos que ya existían se respetan." Blocked: `publicBooking.create/reschedule/requestCode`, `waitlist.join`. `profile` reports unavailability; `slots`/`rescheduleSlots` return no slots; `get`, `cancel`, `verifyCode` stay. Page copy (neutral, user 2026-11-17): "Agenda no disponible por el momento, contactá al negocio".
- S5. Cron: "no se mandan recordatorios automáticos de barberos en 'expired' (cada mensaje cuesta plata)."
- S6. The demo account (`/probar`) never expires.
- S7. Panel banner: "'expiring' o 'grace': "Tu prueba vence el {fecha}. Escribime por WhatsApp para seguir" + link wa.me (número en una variable de entorno)." "'expired': "Tu cuenta está en solo lectura" + el mismo link." "Fechas en America/Argentina/Buenos_Aires."
- S8. /admin: "env `ADMIN_USER_IDS` (userIds de Clerk separados por coma). `adminProcedure` en tRPC y chequeo en el layout de la ruta. Cualquier otro usuario recibe 404."
- S9. /admin table: "nombre, contacto (email/teléfono), fecha de alta, estado, `accessUntil`, días restantes, turnos de los últimos 7 días, turnos de los últimos 7 días que entraron por el link público", "última actividad". Link bookings = `booking.createdBy IS NULL` (no new column). Email and last activity come from Clerk.
- S10. /admin actions: ""+30 días" (extiende desde `max(now, accessUntil)` y pone 'active'), "Suspender", "Reactivar", editar la fecha a mano." "Que sea simple, con los componentes de shadcn que ya existen. Nada de gráficos."
- S11. Tests: "`getAccessState`: los bordes (día 0, -5, +3, +4, suspended)." "El middleware bloquea mutaciones en 'expired' y deja pasar las queries." "`adminProcedure` rechaza a quien no es admin." "La reserva pública rechaza turnos nuevos en 'expired'."
- Out of scope: "Mercado Pago, facturación, mails, página de planes, tabla de pagos".

## Tasks

| ID  | Specs  | Route  | Status | Commit                                                                    |
| --- | ------ | ------ | ------ | ------------------------------------------------------------------------- |
| T0  | S1     | inline | done   | `chore(db): generated migration 0023` (generated, outside code review)   |
| T1  | S1, S2 | inline | done   | `feat(db): account access columns and access rules`                       |
| T2  | S3, S6 | inline | done   | `feat(api): read-only panel and closed public page for expired accounts` |
| T3  | S4, S5 | inline | done   | same commit as T2                                                         |
| T4  | S7     | inline | done   | `feat(web): access banner ... unavailable public page`                    |
| T5  | S8-S10 | inline | done   | `feat(admin): /admin back office ...`                                     |

Risk: item 1 (migration on `account`, additive with backfill), item 2 (new admin guard and access guard).

## Log

- L1 (2026-11-17, user handoff, verbatim excerpt): "Necesito poder habilitar y deshabilitar barberos según si pagan." Full handoff in the session; specs above quote it.
- L2 (2026-11-17, user): "y que pasa si luego quiero agregar shops? esto sigue funcionando para locales como peluquerias y centros de estetica?" → decision: access on `Account`; rule as `assertAccess(account, type)`; neutral public copy. User: "arranca con esos 2 ajustes". Classification table accepted with `booking.cancel` allowed.
- L3 (2026-11-17): implementation notes. Banner copy says "Tu acceso" for paying accounts and "venció" in the grace days (the handoff's "Tu prueba vence" only fits a trial before its date). "Reactivar" sets `active` and keeps the date. A hand-set date means "through that day" in Buenos Aires (23:59:59 -03:00). Demo needs no exemption: the nightly reset recreates its account. Integration fixture `phone-verification` jumps 90 days, so it now sets its account's `accessUntil` far ahead.
- L4 (2026-11-17): checks. `pnpm format`, `lint` (0 errors), `typecheck`, `test` (db/api/web), `build` with `--force`; `pnpm test:integration` 33 + 144 passed; `TZ=UTC TEST_SHIFT_DAYS=1` and `=365 pnpm test` green.
- L5 (2026-11-17, user, verbatim): "deja la migracion en un commit aparte para no meterlo a las review, tanto la de gentle-ai como la de codex adversarial. solo el codigo real deberia ser revisado, divide la pr en working unit commits si es posible" → history rewritten: the generated migration is the first commit, so reviews use it as their base; one commit per work unit after it.
- L6 (2026-11-17): gentle-ai review (lineage review-d1cdea1c577a955e, lenses risk + reliability, range 2badbe9..4a8d568) approved and acknowledged, with 5 advisory findings. User: "dale fixea las 3, la 4 que no se avise en una cuenta vencida". Fixed in a follow-up commit: stale date field in /admin (form keyed by the date), signPhotoUpload documented as allowed, clock-skew margin in the trial integration test, no waitlist slot-freed push for expired accounts (S5b). Finding 5 (demo depends on the nightly reset) kept by decision.
- L7 (2026-11-17): Codex adversarial review (`--base 2badbe9`) verdict needs-attention, one high finding, verified with a runtime probe: `UpdateAccountSettingsSchema` is `createInsertSchema(Account)` minus an omit list, so it picked up `accessStatus`/`accessUntil` and `account.updateSettings` let a barber extend their own access. Fixed: both omitted, regression tests in `schemas.test.ts` and `account.router.test.ts`.
- L8 (2026-11-17): second Codex adversarial pass confirmed the settings fix and found no other non-admin bypass; one medium finding: concurrent "+30 días" lost days (read-then-write). User: "yeah fix it". `admin.extend` is now one atomic UPDATE (`greatest(now(), access_until) + interval`), `extendAccessUntil`/`findAccess` removed, integration test fires two extensions at once and expects +60 days.
- L9 (2026-11-17): third Codex pass confirmed both fixes; one medium finding: `waitlist.pending` still listed manual WhatsApp invitations for an expired account (same S5b intent). Fixed: `pending` returns no items when expired, with a test.
- L10 (2026-11-19): grace raised from 3 to 10 days (`GRACE_DAYS` in `packages/db/src/access-rules.ts`) so the code matches the terms ("Si un pago se atrasa más de 10 días, podemos suspender la cuenta"). Landing FAQ updated to "10 días de gracia".
