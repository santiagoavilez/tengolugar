# Client record (Clientes)

Objective: the barber finds a client by name or WhatsApp, keeps notes on them and sees their visit history. Branch `feat/client-record` from `main`. Delivery: one PR. Test runner: Vitest (`pnpm test`, integration `pnpm test:integration`).

## Specs

- **S1** Search: "búsqueda por nombre o WhatsApp". A search box on `/agenda/clientes` filters the existing client list as the barber types: case- and accent-insensitive match on the name, or a digits match on the WhatsApp (typing `2984 12` matches `5492984123456`). Client-side over the list `booking.clients` already returns (no API change). Empty result: "No encontramos clientes con esa búsqueda".
- **S2** Client record: tapping a client opens their record (route `/agenda/clientes/[key]` or a sheet; writer's choice, keep the Clientes tab active). It shows the name, the WhatsApp link (existing `whatsappUrl`) and S3 and S4.
- **S3** Notes: "notas ("cómo le gusta el corte")". One free-text note per client per barber, editable and saved explicitly ("Guardar nota"), at most 1000 characters, empty clears it. Stored in a new table `client_note` (`accountId`, `professionalId`, `clientKey`, `note`, `createdAt`, `updatedAt`; unique `(professionalId, clientKey)`; composite barber FK like other barber-owned tables). `clientKey` is the same identity `listClients` groups by: the phone digits, or `name:` + lower-trimmed name when there is no phone. Expose the key in `booking.clients` rows (or the new module's list) so the UI can address a client.
- **S4** Visit history: "historial de visitas". The client's appointments with this barber, newest first: date and time (account zone), service name, status (Vino / No vino / Cancelado / Próximo), and the booked price (`coalesce(booking.price, service.price)` once `booking.price` exists on main; until then the service price). Same `clientKey` rule as S3.
- **S5** Tenancy and demo: every query filtered by `accountId` AND `professionalId` from ctx (never input). Another barber's key returns an empty record, never their data. Demo: notes are allowed (agenda data), the demo reset deletes `client_note` rows, and phones follow `visiblePhone` masking.
- **S6** Docs: `packages/api/CLAUDE.md` (procedures, key rule), `packages/db` schema docs if any. The parent updates `apps/nextjs/CLAUDE.md`.

## Tasks

| ID | Specs | Route | Status | Commit |
| -- | ----- | ----- | ------ | ------ |
| T1 | S1-S6 | delegated (Codex, gpt-6.1-sol), parallel with `panel-help` | implemented; parent checks pending | |
| T2 | migration + gate + commit | parent | done | see git log |

## Log

- L1 (2026-11-13, user): "Vamos con lo siguiente / Ficha de cliente en Clientes: búsqueda por nombre o WhatsApp, notas ("cómo le gusta el corte") e historial de visitas. / Delegalo a codex con sol 6.1 como modelo"
- L2 (2026-11-13, parent): defaults chosen without a product question: client identity reuses the `listClients` grouping key; search is client-side (the list is unpaged by design); one note per client. Codex cannot run pnpm/node or git here, so the parent generates the migration (`pnpm db:generate`), runs every check and commits.
- L3 (2026-11-13, Codex): implemented S1-S6 with a client-side accent/case-insensitive name and digits search, a record sheet that keeps Clientes active, explicitly saved 1000-character notes (empty deletes), and newest-first appointment history in the account zone at booked prices. `client_note` has the composite barber FK and per-barber/client uniqueness; all record queries and note writes use both context ids. Masked demo phone identities use opaque transport aliases, resolved in scope while notes retain canonical keys; demo/e2e resets delete notes. Added DB schema/input, service, router, real-Postgres scoping/history/reset and mocked-useTRPC web tests before their implementations. No pnpm/Node/Git, formatter, generator or test command ran: RED/GREEN execution is unverified. Parent still owns migration generation, format/lint/typecheck/unit/integration/build gates, local smoke test, `apps/nextjs/CLAUDE.md` and commit (T2).
- L4 (2026-11-13, parent): migration `0019_client_note` generated (CREATE TABLE only). Smoke test on the demo: search "joaquin" finds "Joaquín", the record opens, a saved note survives a reload. Found and fixed (RED then GREEN): a confirmed visit in the past read "Próximo"; it now reads "Sin marcar" (`now` from the container); the test fixture's dates for it are relative to the real clock.
- L5 (2026-11-13, parent): Gentle AI review review-2b27a819db511904 (risk + reliability) approved and acknowledged; risk found nothing. Both reliability advisories fixed test-first: the note editor waits for a record fetched after opening (no stale cached draft), and a pending_deposit visit reads "Seña pendiente".
