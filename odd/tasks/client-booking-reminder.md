# Booking reminder for the client by web push

Objective: the client who booked can ask for a push reminder the day before the appointment, sent by a daily cron, reusing the barber push stack (VAPID keys, `web-push-sender`, service worker).
Branch `feat/client-booking-reminder` from `main`. Delivery: one PR, work-unit commits per layer (db, api + cron, web, e2e + docs). Test runner: Vitest (`pnpm --filter <pkg> test`), `pnpm test:integration`, Playwright `pnpm test:e2e`.

## Specs

- **S1** Channel: "Dale con notificaciones web push" (L1). WhatsApp Business API is postponed (no CUIT, brand or domain yet); the manual "Avisale por WhatsApp" button stays as it is.
- **S2** Opt-in: on the booking confirmation and on `/reserva/{token}`, while the booking is active and in the future, the client can turn the reminder on ("Avisame el día anterior") and off. Only shown where the browser can receive push (iPhone without the app installed cannot: nothing is shown there). Keyed only by the booking token; one device per booking (turning it on again from another browser replaces it).
- **S3** Sending (assumption, open to change): a Vercel cron runs once a day at 23:00 UTC (20:00 in Argentina; the Hobby plan allows only daily crons and fires within that hour). It sends to every reminder whose booking is active and starts TOMORROW in the account's time zone, once (`sent_at`). Tapping the notice opens `/reserva/{token}`. Cancelled bookings get nothing. A device the push service dropped (404/410) is deleted.
- **S4** The cron route is protected with `CRON_SECRET` (`Authorization: Bearer`); without the variable it refuses every call.
- Out of scope: reminders hours before (needs a frequent cron), WhatsApp, iPhone without install, retrying a failed send.

## Tasks

| ID  | Specs                                                                                                                                                                          | Route  | Status | Commit |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | ------ | ------ |
| T1  | S2, S3: `booking_reminder` table (booking FK cascade, endpoint/keys, `sent_at`), migration 0007, Zod schema                                                                    | inline | [ ]    |        |
| T2  | S2, S3, S4: api `booking-reminder` module (publicKey, subscribe, unsubscribe by token, `sendDueReminders`), `publicBooking.get` returns `reminder`, cron route + `vercel.json` | inline | [ ]    |        |
| T3  | S2: reminder toggle on confirmation and `/reserva/{token}`; service worker tap falls back correctly for client urls                                                            | inline | [ ]    |        |
| T4  | S2-S4: e2e + docs (migrations README, CLAUDE.md, README env)                                                                                                                   | inline | [ ]    |        |

Route evidence: no Writer trigger (each layer depends on the previous one), so the parent writes inline.
Risk: T1 item 1 (migration, new table, additive). T2 item 2 (a new public endpoint keyed by token and a secret-protected cron route).

## Log

- L1 (2026-11-08, the user): "Dale con notificaciones web push los clientes son barberos que alquilan la silla en una barbería. Son 5 clientes potenciales".
- L2 Context (2026-11-08): shop accounts are not needed for those 5 (each rents a chair: single-barber accounts). The app has no cron yet; `docs/evaluation-2026-11.md` notes the free Vercel plan allows daily crons at most, hence S3.
