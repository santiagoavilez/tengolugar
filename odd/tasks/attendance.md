# Attendance ("Vino / No vino") and no-show stats

Objective: the barber marks whether the client came, and sees how many no-shows (and how much money) the month cost, split by booking lead time (< 48 h vs >= 48 h).
Branch `feat/attendance` from `main`. Delivery: one PR, work-unit commits (db, api, web + docs). Test runner: Vitest (`pnpm --filter <pkg> test`), `pnpm test:integration`.

## Specs

- **S1** Storage (L2): reuse `booking.status` (`completed` = came, `no_show` = did not come; `confirmed` and already started = pending) and add `attendance_marked_at` (timestamptz, nullable). No new enum. A cancelled booking is never marked.
- **S2** `booking.markAttendance({ id, status: "completed" | "no_show" })`: only an appointment (not a block) owned by the barber, already started (`startsAt <= now`), with status `confirmed`, `completed` or `no_show` (correctable). `pending_deposit` and `cancelled` are refused. Sets `attendance_marked_at`.
- **S3** `booking.attendanceStats({ from, to })` (calendar days in the account zone, half-open, at most 366 days; L4): for the barber's appointments in range, buckets `< 48 h` and `>= 48 h` (lead = `startsAt - createdAt`) with marked total, `no_show` count and no-show rate; lost money = sum of the service price of each `no_show`; count of started appointments still unmarked.
- **S4** UI: in the booking details, once started and not cancelled, two buttons "Vino" / "No vino"; when marked, a badge with the state and the buttons to change it. In the day agenda, started appointments still unmarked show an indicator. On the barber's home (`/agenda`), a card "Este mes: X ausentes = $Y perdidos" with the `< 48 h` vs `>= 48 h` comparison.
- Plan source: "Fase 1 — Asistencia" of `PLAN-recordatorios.md` (user upload). Assumption: the "dashboard del barbero" is `/agenda`, the only barber home.

## Tasks

| ID  | Specs  | Route  | Status | Commit |
| --- | ------ | ------ | ------ | ------ |
| T1  | S1     | inline | [x]    | 2340929 |
| T2  | S2, S3 | inline | [x]    | 33e4117 |
| T3  | S4     | inline | [x]    | (last commit) |

Route evidence: no Writer trigger (each layer depends on the previous one), so the parent writes inline.
Risk: T1 item 1 (migration, additive nullable column).

## Log

- L1 (2026-11-10, the user): "Lee el plan y inicia por la fase 0 si algo no está claro o difiere de lo que hay en el proyecto pregúntame"
- L2 (2026-11-10, the user): "Dale con status y agregarle attendanceMarkedAt"
- L3 (2026-11-10): T1-T3 done. Checks: format, lint, typecheck, test, build, `test:integration` green; e2e `attendance.spec.ts` (mobile) green plus `agenda-*` and `public-booking` specs. Mutation check: removing the `starts_at <= now` guard of `markAttendance` turns the integration suite red. The e2e console guard caught a `<div>` (Badge) inside a `<p>` in the dialog; fixed.
- Next: Fase 2 (reminders) of the plan.

- L4 (2026-11-10, the user): "Agregalo ahora sí igual no cuesta nada con su commit" (cap the stats range, review finding R1-001).
