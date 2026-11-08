# Notification history for the barber

Objective: every public booking and cancellation the barber is pushed about is also stored, and the barber can read the history from a bell with an unread count in the agenda top bar. Fulbbo's notifications module is copied and trimmed (ADR 0005), fixing its known defects.
Branch `feat/notification-history` from `main`. Delivery: one PR, one work-unit commit per layer (db, api, web, e2e+docs). Test runner: Vitest (`pnpm --filter <pkg> test`), `pnpm test:integration`, Playwright `pnpm test:e2e`.

## Specs

- **S1** History of events: "una página de notificaciones para que esté el historial de las notificaciones, si alguien cancelo, reservo, etc." (L1). Stored events: a public booking ("Nuevo turno") and a public cancellation ("Turno cancelado"), with the same title and body the push already sends. The row is written before the push and on its own: a failed write never fails the booking or the cancellation, and does not stop the push.
- **S2** Reuse: "en fulbbo tengo las notificaciones resueltas, puedes reusar eso y mejorarlo para este dominio" (L1). Copy only what a history needs (list, unread count, mark one read, mark all read) and fix Fulbbo's defects: unread count with `count(*)` (Fulbbo loads every row), one composite index matching the query (Fulbbo has single-column ones), real paging (Fulbbo shows a fixed 50), no per-call Clerk-id lookup (ids come from the barber context), mark-as-read in one scoped `UPDATE`, every timestamp with time zone. Not copied: templates, delivery records, priority, a second push table, user-to-user sending.
- **S3** Entry point, verbatim (L2): "Opción 1: campana en la barra superior." "Cuando los avisos push ya están activos, ocultá el botón "Activar avisos" y poné en su lugar la campana con el contador de no leídas." "Cuando todavía no están activos, mostrá la campana igual, y arriba de la lista de notificaciones un banner: "Activá los avisos para enterarte al instante", con el botón para activarlos." "La navegación de abajo queda como está: Agenda + Ajustes."
- **S4** The list: newest first, unread ones marked. Tapping one marks it read and opens the agenda on that day (the same URL the push opens). "Marcar todas como leídas". More rows load on demand.
- **S5** Assumption (not stated by the user, open to change): with notices active, turning them off moves from the top-bar sheet to the top of the notifications page. The same spot explains the states where notices cannot be turned on (iPhone without the app installed, permission blocked, error), as the sheet does today.
- Out of scope: deleting notifications, retention/cleanup of old rows (follow-up), notifications for the barber's own panel actions, real-time push into an open page beyond polling.

## Tasks

| ID | Specs | Route | Status | Commit |
|---|---|---|---|---|
| T1 | S1, S2: `notification` table (account + professional composite FK, `read_at`, index `(account_id, professional_id, created_at desc, id)`), migration 0006, Zod schemas | inline | [x] | 10bb51d |
| T2 | S1, S2, S4: api `notification` module (list with cursor paging, unread count, mark one read, mark all read) + record on public create and cancel | inline | [x] | c62006a |
| T3 | S3, S4, S5: bell with unread count in the top bar, `/agenda/notificaciones` page (banner, push controls, list, mark all read, load more) | inline | [x] | (next commit after c62006a; hash recorded with T4) |
| T4 | S1-S5: e2e (public booking -> bell count -> list -> tap opens the day) + docs (migrations README, CLAUDE.md, e2e README) | inline | [ ] | |

Route evidence: no Writer trigger (each layer depends on the previous one), so the parent writes inline.
Risk: T1 item 1 (migration, new table). T2 item 3 is not hit (new procedures only), but it touches the public booking flow: the write must never fail a booking. Native review runs per commit when RDD assesses it due.
Forecast: about 1100 authored changed lines, mostly tests.

## Log

- L1 (2026-11-06, the user, from `odd/tasks/agenda-settings-nav.md` S3): "en un futuro dejar incluso una página de notificaciones para que esté el historial de las notificaciones, si alguien cancelo, reservo, etc. Eso para follow up, en fulbbo tengo las notificaciones resueltas, puedes reusar eso y mejorarlo para este dominio". 2026-11-08: "Sigamos con el historial de notificaciones".
- L2 (2026-11-08, the user, choosing the entry point): "Opción 1: campana en la barra superior. Cuando los avisos push ya están activos, ocultá el botón "Activar avisos" y poné en su lugar la campana con el contador de no leídas. Cuando todavía no están activos, mostrá la campana igual, y arriba de la lista de notificaciones un banner: "Activá los avisos para enterarte al instante", con el botón para activarlos. La navegación de abajo queda como está: Agenda + Ajustes."
- L3 Exploration (2026-11-08): today only public create (`public-booking.service.ts:253`) and cancel (`:307`) push, through `tellBarber` (3.5 s budget), and nothing is stored. Latest migration is 0005. Fulbbo defects listed in S2 were found in `fulbito/packages/api/src/modules/notification/` and `packages/db/src/schema/notification.ts`.
- L4 T1 (2026-11-08): table + migration 0006 + input schemas, db unit 111/111 and integration 32/32, migration applied on the test DB. Also added `notification` to `truncateAll` and to the e2e `resetUserData` (its restrict FK would block deleting the barber). RDD review (risk + reliability) approved and acknowledged; advisory: the list index is `DESC NULLS LAST`, so the list query must order `desc nulls last` to use it (handled in T2, checked with EXPLAIN).
- L5 T2 (2026-11-08): `notification` module (list with id cursor + one extra row for `nextCursor`, unread count via `count(*)` on the partial index, mark one / mark all read as one scoped UPDATE that keeps the first read time) and `recordNotice` wired into public create and cancel, written before the push; a failed write is logged and the push still goes. api unit 216/216, integration 68/68. The list query orders `desc nulls last`; an EXPLAIN test with seq scan off proves no Sort step, and it goes red with plain `desc` (the T1 advisory was right).
- L6 T2 review: assessed medium / `under_budget` against 10bb51d, no review due yet (pending in the slice). Hash note: amending a commit to write its own hash changes the hash, so hashes are recorded in the following commit.
- L7 T3 (2026-11-08): `NotificationBell` (link to `/agenda/notificaciones`, unread count polled every 30 s while visible, `99+` cap) in the top bar: with notices on it replaces the push button, otherwise both show (reading of L2: "mostrá la campana igual"). `/agenda/notificaciones`: S3 banner when off, `PushSettings` otherwise (turn off, iPhone/blocked/error explanations, S5), "Marcar todas como leídas" only with unread rows, list with unread dot, tap marks read and opens `url`, "Ver más" with the cursor. `SettingsHeader` takes an optional back link. web 309/309, full gate and build green.
- Next: T4.
