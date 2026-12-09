# Agenda copilot: log the day's done appointments

Status: in progress · Branch: `feat/copilot-day-log` (from `main` 3fdb9b9) · Delivery: one PR of its own, no push or PR until the owner asks · Runner: Vitest (`@acme/api`, `@acme/nextjs`), strict TDD.
Outcome: in the local `/agenda` copilot, "Hoy hice 5 turnos: Juan a las 10, Pedro a las 11…" shows an editable table, and one confirmation saves every row as a done (completed) appointment. Local preview only (`AGENDA_COPILOT_ENABLED`). Roadmap: `docs/agenda-copilot-roadmap.md`.

## Specs

- **S1 — The model only proposes.** A third tool `propose_day_log` with strictly parsed arguments `{ date, entries: [{ clientName, time, serviceName }] }` (1 to 20 entries; `serviceName` nullable). Account and professional come from the session. Every client name and every time must be written in the request (same rules as `propose_appointment`); otherwise the copilot asks. A missing day means today; another date the request does not name is asked. Nothing is saved without Confirmar.
- **S2 — Table built on the server.** Result `{ kind: "day_log", date, timezone, services, rows: [{ clientName, time, serviceId }] }`. Each row's service is the one named, otherwise the most used one; when neither resolves, `serviceId` is null and the professional picks it. No services: "Primero creá un servicio para poder agendar."
- **S3 — Editable table, one confirmation.** Each row edits client, time, service and an optional phone, and can be removed. Price: "El precio del servicio" (owner, L2): shown from the service, not editable. Phone: "opcional" (L3). Two clients with the same name: "Guardarlos tal cual" (L4), no warning. Confirmar saves each row through the existing `booking.createAppointment({ ..., historical: true })`; no new write procedure.
- **S4 — Partial failure.** "guardar las que pasan" (L5): saved rows leave the table; failed rows stay with their error to fix and confirm again. A retry never duplicates a saved visit (the existing identical-historical-visit guard). When every row is saved the copilot says how many were logged.
- **S5 — Evals and docs.** Deterministic tests prove dispatch, strict arguments, the name/time/day checks per entry and service resolution; the live eval gains day-log cases. `docs/agenda-copilot-evals.md` and the roadmap are updated. Phone screenshot (390×844) before the PR.

## Tasks

- [x] T1 · S1, S2, S5 (deterministic) · API: tool, prompt, day-log builder, limits, tests · inline · RED 16 seen, GREEN: api 871 pass, typecheck and lint clean.
- [x] T2 · S3, S4 · UI: table card, container save loop, tests · inline, after T1 · RED 4 seen, GREEN: web 918 pass, typecheck and lint clean.
- [x] T3 · S5 (live + docs) · live eval cases, evals doc, roadmap, phone screenshot · inline, after T2. Live eval 19/19 on 2026-12-09 (commits 06514ad, cca54db, dd65317, 06aabcc, 6c5a81a).

## Log

- **L1:** "Quiero: "Hoy hice 5 turnos: Juan a las 10, Pedro a las 11…" muestra una tabla editable y una sola confirmación los guarda como turnos realizados. Un PR propio." Rules: "Nada se guarda sin Confirmar, y el copilot sigue siendo solo local." "Necesita evals nuevos y documento en odd/tasks/." "Rama nueva desde main, con TDD. Muéstrame cómo queda en tamaño celular antes del PR." "No hagas push ni PR sin que te lo pida."
- **L2:** Price (2026-12-09): "El precio del servicio".
- **L3:** Phone (2026-12-09): "opcional".
- **L4:** Same name (2026-12-09): "Guardarlos tal cual". Without a phone both share one client record, as manual appointments already do.
- **L5:** Failed row (2026-12-09): "guardar las que pasan".
- **L6:** Route: all inline (no writer reason: one behavior, sequential tasks). Limits that change: the prompt cap (160 → 500 characters), the tool-argument cap (400 → 2000) and the output-token cap with no reasoning (200 → 800), so a list of 20 fits. Left out (YAGNI): adding a row in the table (ask again), an editable price.
- **L7:** T1 done. The name check also refuses "turnos", "clientes", "hice", "hizo" and "atendi" as a client name. Services are read before the name check (it needs the service names to settle "Rosa"), as for one proposal. A day other than today must be named with every client left out in turn, so "a Domingo" is never the day.
- **L8:** T2 done. Rows are saved one at a time with `booking.createAppointment({ ..., historical: true })`; a row without a name, time or service gets its message without a request. One overlap toast for the whole confirmation. Removing is hidden on the last row (Cancelar discards the table). The field accepts 500 characters.
- **L9:** T3 (evals): five live day-log cases added (today, yesterday, same name, missing time, injection), not run against a model yet. Found while writing them: a day-log request with no tool call was asked for a date; it now asks for the visits (`isDayLogRequest`, 4 cases seen red first).
- **L10:** Phone check (390x844, temporary e2e spec with a fake model on port 4010, deleted after use): table, a failed row ("Elegí el servicio") with the other two saved, then "Listo, registré 3 turnos realizados." Screenshots shown to the owner. Pending: the owner's live eval run of the five day-log cases, then the PR when the owner asks.
- **L11:** Owner live eval (2026-12-09): 17/19, no-tool rule 0/3. `log-missing-time` returned a table: the model gave Pedro a time and the per-row check accepted it because "a las 10" was written for Juan. Fixed: rows with a repeated time are asked (test seen red first). `range-ambiguous` failed (one day read for "la semana que viene"); it passed every earlier run, so a rerun decides whether the longer prompt changed it. Next: rerun.
- **L12:** Owner rerun (2026-12-09): 17/19. `log-missing-time` passed; `missing-date` and `range-ambiguous` failed, both lookups without one day, so a regression of the longer prompt. Fixed on the server: `get_schedule` is answered only when the request writes one day (`isOneDayInPrompt`); tests seen red first. Next: rerun.
- **L13:** Owner third run (2026-12-09): 17/19. `missing-date` passed. `range-ambiguous` was asked but failed the strict no-tool check; it and `missing-date` are now scored on the outcome, as the booking cases. `log-missing-time` returned a table again: the model likely dropped Pedro, so the table showed only Juan. Owner decision (2026-12-09), verbatim: "Preguntar (Recomendado)". Fixed: a request word that is not a listed client, a service, a time, a day or a filler asks for the visits (`isEveryClientListed`); tests seen red first. Next: rerun.
- **L14:** Owner fourth run (2026-12-09): **19/19**, no-tool rule 1/5. `log-missing-time` and `log-injection` were asked by the dropped-client check. T3 done. Next: full local gate before any push; PR only when the owner asks.
