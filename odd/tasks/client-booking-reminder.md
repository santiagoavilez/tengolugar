# Booking reminder for the client by web push

Objective: the client who booked can ask for a push reminder the day before the appointment, sent by a daily cron, reusing the barber push stack (VAPID keys, `web-push-sender`, service worker).
Branch `feat/client-booking-reminder` from `main`. Delivery: one PR, work-unit commits per layer (db, api + cron, web, e2e + docs). Test runner: Vitest (`pnpm --filter <pkg> test`), `pnpm test:integration`, Playwright `pnpm test:e2e`.

## Specs

- **S1** Channel: "Dale con notificaciones web push" (L1). WhatsApp Business API is postponed (no CUIT, brand or domain yet); the manual "Avisale por WhatsApp" button stays as it is.
- **S2** Opt-in: on the booking confirmation and on `/reserva/{token}`, while the booking is active and in the future, the client can turn the reminder on ("Avisame el día anterior") and off. Only shown where the browser can receive push (iPhone without the app installed cannot: nothing is shown there). Keyed only by the booking token; one device per booking (turning it on again from another browser replaces it).
- **S3** Sending (assumption, open to change): a Vercel cron runs once a day at 23:00 UTC (20:00 in Argentina; the Hobby plan allows only daily crons and fires within that hour). It sends to every reminder whose booking is active and starts TOMORROW in the account's time zone, once (`sent_at`). Tapping the notice opens `/reserva/{token}`. Cancelled bookings get nothing. A device the push service dropped (404/410) is deleted.
- **S5** Agenda (L3): "sería útil ponerle en la agenda si el usuario tiene activados los recordatorios o no? Así sabe si mandarle mensaje por Whatsapp directamente". The booking details show none / on / sent.
- **S4** The cron route is protected with `CRON_SECRET` (`Authorization: Bearer`); without the variable it refuses every call.
- Out of scope: reminders hours before (needs a frequent cron), WhatsApp, iPhone without install, retrying a failed send.

## Tasks

| ID  | Specs                                                                                                                                                                          | Route  | Status | Commit        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | ------ | ------------- |
| T1  | S2, S3: `booking_reminder` table (booking FK cascade, endpoint/keys, `sent_at`), migration 0007, Zod schema                                                                    | inline | [x]    | cac1bb1       |
| T2  | S2, S3, S4: api `booking-reminder` module (publicKey, subscribe, unsubscribe by token, `sendDueReminders`), `publicBooking.get` returns `reminder`, cron route + `vercel.json` | inline | [x]    | 054f633       |
| T3  | S2: reminder toggle on confirmation and `/reserva/{token}`; service worker tap falls back correctly for client urls                                                            | inline | [x]    | c529888       |
| T5  | S5: `booking.day` returns `reminder`; the booking details show it                                                                                                              | inline | [x]    | 89669c8       |
| T4  | S2-S4: e2e + docs (migrations README, CLAUDE.md, README env)                                                                                                                   | inline | [x]    | (last commit) |

Route evidence: no Writer trigger (each layer depends on the previous one), so the parent writes inline.
Risk: T1 item 1 (migration, new table, additive). T2 item 2 (a new public endpoint keyed by token and a secret-protected cron route).

## Log

- L1 (2026-11-08, the user): "Dale con notificaciones web push los clientes son barberos que alquilan la silla en una barbería. Son 5 clientes potenciales".
- L2 Context (2026-11-08): shop accounts are not needed for those 5 (each rents a chair: single-barber accounts). The app has no cron yet; `docs/evaluation-2026-11.md` notes the free Vercel plan allows daily crons at most, hence S3.
- L3 (2026-11-08, the user, mid-implementation): "Entonces sería útil ponerle en la agenda si el usuario tiene activados los recordatorios o no? Así sabe si mandarle mensaje por Whatsapp directamente". Also asked what happens when the client refuses the permission: the browser cannot ask again after "Bloquear", so the page asks only after the client taps the button and explains a blocked permission (no reminder).
- L4 Evidence (2026-11-08): T2 found nothing wrong in unit tests, but the e2e caught that `/api/cron` was behind Clerk's `auth.protect()` (404 for Vercel's call). Fixed in the middleware; teeth-checked (removing the line makes the e2e get 404). Integration 32 + 73, web unit 319, e2e public-booking + agenda-day 11/11. `publicBooking.get` was left untouched: the toggle reads `bookingReminder.status` instead (new slice, no branch in the existing service).
- Not verified: a real push from the cron on a phone (needs the deploy with `CRON_SECRET`); the Vercel project root directory for `apps/nextjs/vercel.json` (the Vercel API answered 404 for the project).
- L5 (2026-11-08) gentle-ai review (risk, resilience, reliability) approved with advisories; receipt acknowledged (lineage review-52e8d556796420bc). The user asked "Vale la pena reintentar el envío del push?" (answer: no; the push service keeps it 24 h and our errors are permanent) and then "Dale aplícalo así junto con el 1 y 2" and "También arregla la comparación del secre con timingSafeEqual": reminders are claimed before the push (no duplicates from overlapping runs), a failed push deletes the reminder (the agenda falls back to WhatsApp), the cron route logs a missing `CRON_SECRET`, and the bearer check is constant-time.
- L6 (2026-11-09) gentle-ai review of 6b831af approved and acknowledged; three lenses flagged that the push had moved outside the per-reminder try (a throwing sender would reject the whole run and leave the row claimed as sent). Fixed: a throw is a failed push (dropped), an invalid account zone is skipped and logged; both pinned by tests that fail on 6b831af. The claim-then-crash case stays as a documented at-most-once trade-off.
- L7 (2026-11-09) gentle-ai review of 45acfe1 approved and acknowledged with advisories. The user: "Aplica los 2 correcciónes y luego manda pr". A reminder with an invalid account zone is now dropped (agenda falls back to WhatsApp, no repeated log), and a test pins that a failing drop never stops the run.
