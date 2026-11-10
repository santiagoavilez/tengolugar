# Day-before reminders: automatic push + manual WhatsApp list

Objective: every appointment of tomorrow gets one reminder, by push when the client turned it on, otherwise from the barber's "Recordatorios para mandar hoy" list by WhatsApp; never two.
Branch `feat/reminders` from `main`. Delivery: one PR, work-unit commits (db, api, web + docs). Test runner: Vitest (`pnpm --filter <pkg> test`), `pnpm test:integration`, Playwright e2e.

## Specs

- **S1** Storage (L2): `booking.reminder_sent_at` (timestamptz, nullable) and `booking.reminder_channel` (enum nullable: `push`, `whatsapp_manual`; room for `whatsapp_api` later), set together. The migration copies the existing `booking_reminder.sent_at` as channel `push`. `booking_reminder` keeps only the client's push device; its `sent_at` is no longer read (dropped in a later PR).
- **S2** Business rule (plan): remind the appointments of **tomorrow** (account zone), not cancelled, with `reminderSentAt IS NULL`. Push goes out automatically to every client with an active push device, whatever the lead time (L3). Without push, only appointments booked with `>= 48 h` lead (`startAt - createdAt >= 48h`, constant `REMINDER_MIN_LEAD_HOURS = 48`) appear in the manual list (L3).
- **S3** Claim (plan): marking the booking as reminded is atomic (`UPDATE ... WHERE reminder_sent_at IS NULL RETURNING`): 1 row = send, 0 = someone else did, do not send. A failed push releases the claim (`reminder_sent_at` back to null) and deletes the device, so the booking falls into the manual list.
- **S4** Cron: the existing `GET /api/cron/booking-reminders` (Bearer `CRON_SECRET`, else 401) uses this logic; it runs at `0 13 * * *` (13:00 UTC = 10:00 Argentina, L4). Returns and logs a JSON summary. Calling it twice in a row sends nothing twice.
- **S5** tRPC (barber, `professionalProcedure`): `booking.reminderList()` = the barber's manual candidates of tomorrow (S2, no push device, with a phone); `booking.markReminderSent({ id })` = claim with channel `whatsapp_manual`.
- **S6** UI: section "Recordatorios para mandar hoy" on `/agenda`: client, service, day and time, button "Recordar por WhatsApp" that opens `https://wa.me/<telefono>?text=<encodeURIComponent(mensaje)>` and calls `markSentManually`; the item disappears. Message:
  > Hola {nombre}, te recuerdo tu turno de {servicio} mañana {día} a las {hora} con {barbero}. ¿Confirmás? Respondé SÍ o NO PUEDO.

  The booking details show the reminder state: "Enviado por push el …", "Enviado por WhatsApp el …", "Pendiente", "No aplica: reservado con menos de 48 h". The existing "Recordar por WhatsApp" button there also marks it sent.
- Plan source: "Fase 2 — Recordatorios del día" of `PLAN-recordatorios.md` (user upload). Assumptions: the cron keeps its path (`booking-reminders`, not `recordatorios`); the message says "el {día}" instead of "mañana {día}" when sent from the details for another day.

## Tasks

| ID  | Specs      | Route  | Status | Commit |
| --- | ---------- | ------ | ------ | ------ |
| T1  | S1         | inline | [x]    | 4ce7a03 |
| T2  | S2-S5      | inline | [x]    | 6d53d3b, a09cbe2 |
| T3  | S6         | inline | [x]    | (last commit) |

Route evidence: no Writer trigger (each layer depends on the previous one), so the parent writes inline.
Risk: T1 item 1 (migration with a data backfill); T2 item 4 (claim/release under concurrent cron runs).

## Log

- L1 (2026-11-10, the user): "continua con la fase 2"
- L2 (2026-11-10, the user): storage "En el turno (Recomendado)" — `booking.reminder_sent_at` + `reminder_channel`.
- L3 (2026-11-10, the user): 48 h rule "Solo a WhatsApp (Recomendado)" — push always goes out.
- L4 (2026-11-10, the user): cron hour "10:00 AR (Recomendado)".
- L5 (2026-11-10): T1 done. Backfill checked on a scratch DB (0000-0009, seed, 0010): a pushed reminder is copied as `push`, unsent ones stay null, the CHECK rejects a channel without a date. RDD review (risk lens) approved and acknowledged.
- L6 (2026-11-10): T2 done. Date helpers moved to `packages/api/src/lib/calendar-day.ts` (were duplicated). The day view's `reminder` became `{ state: sent|push|pending|short_lead }`; the dialog's state text ships with T2 so no commit breaks the web typecheck. Client copy "la noche anterior" → "el día anterior" (10:00 cron). Mutation check: dropping `reminder_sent_at IS NULL` from the push claim turns 3 integration tests red. Integration test calls the cron twice (concurrently, then again): one push.
- L7 (2026-11-10): T2 RDD review (risk, resilience, reliability) approved and acknowledged, with advisories. Fixed: R3-release-reopens-claim (the push claim now requires the device row to still exist, so an overlapping run cannot re-claim a booking another run released; a test reproduces it and fails without the guard) and R3-schema-doc-misattached. Open, for the user: R4-cron-cutover-gap (one day without push if the deploy lands between 13:00 and 23:00 UTC; calling the cron by hand once after the deploy covers it, since it is idempotent) and R4-late-subscriber-orphaned (a client who turns push on after the 10:00 run gets no reminder, and is not in the WhatsApp list either).
- L8 (2026-11-10): T3 done. `/agenda` shows "Recordatorios para mandar hoy" (`reminder-list.tsx` presentational + `reminder-summary.tsx` container); the dialog's WhatsApp button sends the plan's message signed with the barber's name (from the cached `account.me`) and calls `markReminderSent`. Checks: format, lint, typecheck, test (api 250, web 389), build, `test:integration` green; full e2e 29/29 (new `reminders.spec.ts` at 390px: 48 h rule, wa.me message, DB `whatsapp_manual`, item leaves the list, dialog states).
- Next: the user decides R4-late-subscriber-orphaned and whether to run the cron by hand after the deploy (L7).
- L9 (2026-11-10): Range review (reliability) approved and acknowledged. Fixed: R3-early-manual-tap-suppresses-push (a WhatsApp from the details of a client with push is not recorded, so the push still goes out; the test fails without the guard), R3-silent-mark-failure (toast on a failed record), R3-empty-professional-name (no dangling "con"). Still open for the user: R3/R4 late push subscriber.
- L10 (2026-11-10, the user): "el cron en vercel hobby solo puede correr una vez al dia por cada trabajo, tendrias que agregar otro job. dejalo asi, igual en el futuro voy a subir a plan pro cuando los clientes empiecen a pagar y se acabe la prueba gratuita (aun no hay clientes pagando)". Late push subscriber gap accepted; revisit on the Pro plan.
- L11 (2026-11-10): Third review (reliability) approved and acknowledged. Fixed R3-server-mark-ignores-push-device: `markReminderSent` no longer claims a booking with a push device (server rule, not only the dialog); the test fails without it. Accepted as advisories: a push that fails AND whose release also fails stays marked as push (logged); "Pendiente" shows on any unreminded appointment booked 48 h ahead, whatever its date.
