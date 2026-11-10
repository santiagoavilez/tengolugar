# Waitlist: offer a freed slot to the clients waiting for one

Objective: when an appointment is cancelled, the clients on the barber's waitlist who match the day and time band hear about it (push, or the barber's WhatsApp list); the first one who books keeps it.
Branch `feat/waitlist` from `main` (after #36 and #37). Delivery: one PR, work-unit commits (db, api, web + docs). Test runner: Vitest (`pnpm --filter <pkg> test`), `pnpm test:integration`, Playwright e2e.

## Specs

- **S1** Storage (plan): "Tabla `waitlist_entries`: `id`, `orgId`, `barberId`, `clientName`, `clientPhone`, `preferredDate` (date, nullable = cualquier día), `preferredSlot` (`manana` | `tarde` | `cualquiera`), `status` (`activo` | `avisado` | `reservo` | `vencido`), `createdAt`, `notifiedAt`." Repo names: table `waitlist_entry`, `account_id` + `professional_id`, enums in English (`morning|afternoon|any`, `active|notified|booked|expired`), plus the client's optional push device and `expires_at` (S6). One notice per entry and freed slot is recorded, so nobody hears about the same slot twice (assumption).
- **S2** Join (plan): "En la página pública de reservas: \"Avisame si se libera un turno\" (nombre, WhatsApp, día y franja preferidos). Ofrecer activar push en ese momento."
- **S3** Slot freed (plan): "Cuando un turno se cancela (por cualquier camino: barbero, cliente o \"NO PUEDO\"), ejecutar `onSlotFreed(appointment)`:" "Solo si el turno empieza en más de 2 horas." "Buscar entradas `activo` del mismo barbero que coincidan con el día y la franja." "Con push: mandar \"Se liberó un turno {día} {hora} con {barbero}\" con link a la reserva con ese horario preseleccionado." "Sin push: mostrarlas en el panel del barbero como \"Avisar a lista de espera\", con botón `wa.me` y mensaje armado." The panel lives in `/agenda/clientes`, next to the reminders (assumption, after #37). "NO PUEDO" arrives by WhatsApp, so it is the barber's cancel. Band (assumption): morning = starts before 13:00 local, afternoon = from 13:00.
- **S4** Race (plan): "Se lo queda el primero que reserva. Verificá que el flujo de reserva ya impida dos turnos en el mismo horario (constraint o chequeo transaccional); si no lo impide, agregalo." Already true: the `booking_no_overlap` EXCLUDE constraint (migration 0001). Everyone matching is told at once.
- **S5** Re-notify (L3): an entry already told about a slot keeps getting the next ones until it books or expires ("Sí, sigue en lista (Recomendado)").
- **S6** Lifecycle (plan + L2): "Marcar `reservo` cuando esa persona reserva y `vencido` cuando pasa la fecha preferida." Same person = same WhatsApp number (digits) booking with the same barber (assumption). An entry without a preferred date expires 7 days after joining ("7 días").
- Done when (plan): "cancelar un turno avisa a la lista de espera y el horario se puede volver a reservar sin choques."

## Tasks

| ID  | Specs   | Route  | Status | Commit |
| --- | ------- | ------ | ------ | ------ |
| T1  | S1      | inline | [x]    | 3568961, c1c5a33 |
| T2  | S2-S6   | inline | [x]    | d9ee1a0, b7081f1 |
| T3  | S2, S3  | inline | [x]    | 49b738d, (review-fix commit) |

Route evidence: no Writer trigger (each layer depends on the previous one), so the parent writes inline.
Risk: T1 item 1 (new migration); T2 item 4 (concurrent notices and bookings), item 2 (public, unauthenticated join).

## Log

- L1 (2026-11-10, the user): "sigue con la siguiente fase" (Fase 3 — Lista de espera para llenar huecos, `PLAN-recordatorios.md`).
- L2 (2026-11-10, the user): expiry of an entry without a preferred date: "7 días".
- L3 (2026-11-10, the user): notified entries keep getting later slots: "Sí, sigue en lista (Recomendado)".
- L4 (2026-11-10, the user): put on standby for the Clientes view (#37): "agrega esto a las fases del plan, pero priorizalo y deja las demas fases en standby". Resumed after #37 merged: "y luego sigue con la siguiente fase".
- L5 (2026-11-10): T1 (3568961) gentle-ai review (risk) approved and acknowledged (lineage review-100feac97433bd72). Advisory R1-001 fixed in the next commit: `waitlist_notice` now references its entry with a composite FK `(account_id, entry_id)`, so a notice can never carry another account's id; 0011 regenerated (never applied to a shared database).
- L6 (2026-11-10): T2 done: module `waitlist` (join public; pending + markNotified for the barber; hooks `onSlotFreed` / `onBooked` called by both cancel paths and both create paths; expiry in the daily cron, summary field `waitlistExpired`). Push link: `/{slug}?fecha=YYYY-MM-DD&hora=HH:MM`. Barber list derived from cancelled appointments whose start is still free, more than 2 h ahead, minus notices already recorded. Checks: format, lint, typecheck, test, build, `test:integration` (90) green. Mutation check: dropping the still-free filter of `listFreedSlots` turns its integration test red.
- L7 (2026-11-10): T2 gentle-ai review (risk, resilience, reliability) approved and acknowledged (lineage review-5828e6dd5f607639), 10 advisories. Fixed: R4-001/R3-003 (a cancellation waits for the waitlist at most 3.5 s, `withinBudget`; router test fails without it) and R4-003/R3-001 (the cron isolates the expiry failure: logs it, `waitlistExpired: null`, the reminders summary stands). Not a defect: R3-002 (`normalizeArgentineWhatsapp` returns null, never throws). Accepted, for the user: R1-001 (anyone who knows a waiting client's number can re-join with it and replace the device: there is no proof of ownership without login), R1-002 (no rate limit on joins beyond one per phone per barber), R4-002 (a transient push failure drops the device, like the reminders), R3-004 (a client who joins with push after a cancellation does not hear about that already-free slot), R3-005 (0011 was edited in place: a local DB that applied the earlier 0011 needs a reset; no shared DB ever ran it).
- L8 (2026-11-10): T3 done. Public page: "Avisame si se libera un turno" sheet (name, WhatsApp, day or any, band, optional push with the browser permission asked only on submit); `/{slug}?fecha=&hora=` opens on that day and picks that time once the service grid loads. `/agenda/clientes`: "Avisar a lista de espera" (`WaitlistSummary` + presentational `WaitlistNotices`), wa.me message "Hola {nombre}, se liberó un turno el {día} a las {hora} con {barbero}. Si te sirve, reservalo acá: {link}", recorded with `markNotified`. `browserSubscription` moved to `lib/push.ts`; `appOrigin` added to public-config. e2e `waitlist.spec.ts` (join -> barber cancels -> notice with message and link -> DB `whatsapp_manual`, entry `notified` -> link preselects). Also hardened `public-booking.spec.ts` (cron summary has `waitlistExpired`; heading by role, the route announcer repeats the title).
- L9 (2026-11-10): Branch review (reliability) approved and acknowledged (lineage review-b2da94b3f7a8f7f4). Fixed: R3-001 (the notice's time was picked on whatever day loaded first; changing the day now drops it; the test failed before the fix) and R3-003 (closing the entry after a booking is also capped at 3.5 s). Accepted: R3-002 (the push-join path has no automated test: the browser permission prompt is not scriptable in the e2e), R3-004 (past the 3.5 s budget, a serverless runtime may freeze the rest of the fan-out, leaving a claimed notice whose push never went out; same trade-off as the barber's notice).
