# Clients view: `/agenda/clientes`

Objective: one barber screen for clients: the monthly no-show card, today's WhatsApp reminders, and every client who booked (name and number), moved out of the agenda home.
Branch `feat/clients` stacked on `feat/reminders` (PR #36). Delivery: one PR (api, web + docs). Test runner: Vitest, `pnpm test:integration`, Playwright e2e.
Plan position: inserted before Fase 3 (waitlist), which is on standby (L1; its T1 work is stashed as "standby: waitlist T1").

## Specs

- **S1** (L1): "todo lo de los recordatorios y el tema de los ausentes esten en otra vista llamada \"/clientes\"" — route `/agenda/clientes` (L2). The agenda home no longer shows the reminders list nor the attendance card; the booking details keep their per-booking reminder and attendance controls (assumption).
- **S2** (L1): "que ahi le salga el listado de clientes con el mensaje que hoy esta en agenda diciendo este mes: 0 ausentes = 0 perdidos" — the existing attendance card, unchanged, at the top.
- **S3** (L1): "tambien que ahi le salga la lista de recordatorios por enviar hoy" — the existing "Recordatorios para mandar hoy" list, unchanged.
- **S4** (L1): "pero que tambien pueda ver la lista de los clientes con el numero y nombre con el que reservaron" — every client from the barber's appointments (cancelled ones included), one row per client: the same WhatsApp number (digits) is one client; without a number, the same name. Shows the latest name and number used, a WhatsApp link, how many appointments, and the last one. Newest first (assumptions).
- **S5**: the bottom nav gets a third tab "Clientes".
- **S6** (L3, L4): reserve the slug `barberia`, so future shop pages `/barberia/{slug_barberia}/barbero/{slug_barbero}` never cover a barber's public link `/{slug}`.

## Tasks

| ID  | Specs  | Route  | Status | Commit |
| --- | ------ | ------ | ------ | ------ |
| T1  | S4     | inline | [x]    | a1e55bc |
| T2  | S1-S5  | inline | [x]    | last commit |
| T3  | S6     | inline | [x]    | 4c78663 |

Risk: T1 item 2 (a new barber read: must be scoped by account and professional).

## Log

- L1 (2026-11-10, the user): "antes de la schema prefiero que todo lo de los recordatorios y el tema de los ausentes esten en otra vista llamada \"/clientes\" que ahi le salga el listado de clientes con el mensaje que hoy esta en agenda diciendo este mes: 0 ausentes = 0 perdidos / tambien que ahi le salga la lista de recordatorios por enviar hoy pero que tambien pueda ver la lista de los clientes con el numero y nombre con el que reservaron. agrega esto a las fases del plan, pero priorizalo y deja las demas fases en standby"
- L2 (2026-11-10, the user): route "/agenda/clientes (Recomendado)".
- L3 (2026-11-10, the user): "si luego sumo barberias se romperian los slug de los barberos osea si la ruta va en la raiz que pasa si quiero mostrar /barberia/{slug_barberia}/barbero/{slug_barbero}? la idea es que no afecte el link publico de los barberos"
- L4 (2026-11-10, the user): "si, sumala a este PR". Production checked first (read-only): 1 professional, none with slug `barberia`. RED (test lists `barberia`) then GREEN.
- L5 (2026-11-10): T1 done: `booking.clients` (repository groups by phone digits, else lower(trim(name)); blank phones count as none). Mutation check: dropping the account/professional filter turns the integration test red.
- L6 (2026-11-10): T2 done: `/agenda/clientes` (ClientsContainer + presentational ClientList), third nav tab, card and reminders removed from the agenda home. Checks: format, lint, typecheck, test, build green; full e2e 29/29 (attendance and reminders specs now read the card and the list on /agenda/clientes and assert the home no longer shows the list).
