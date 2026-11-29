# Deposit (seña)

Objective: a business can ask for a deposit (transfer to an alias) before a public booking is confirmed. Branch `feat/deposit`. Delivery: ask-on-risk. Runner: Vitest (`pnpm test`, `pnpm test:integration`).

## Specs

- **S1 — Individual first, one person handles everything.** "si el kind es profesional y no shop, todo lo va a manejar la profesional independiente." For an `individual` account the professional sets the amount and alias, sees the deposit and approves or rejects it. No roles involved.
- **S2 — Who approves and who sees is easy to change, per business.** "Deja los permisos y quien ve la seña de forma que sea facil de cambiar. Esto va a variar entre negocio y negocio." Policy lives in ONE place (`packages/api/src/modules/deposit/deposit-policy.ts` + `capabilities.ts`), never in procedures or components.
- **S3 — Shops default: one business alias, the owner (admin) handles it.** "La mayoría manejan un alias para todo el negocio y todo lo maneja la administradora del negocio." Assumption: until shops ship, the shop default is the owner (`org:admin`); a per-business override is a shops task (T6).
- **S4 — Do not block on the interview.** "No bloquees el desarrollo por estás preguntas, cuando vaya a las entrevistas ahí lo cambiamos si es necesario."
- **S5 — Deposit on → booking starts pending.** When the deposit terms resolve (amount > 0 and an alias), a public booking starts `pending_deposit` with `holdExpiresAt = now + Account.holdMinutes` and a snapshot of the amount. Otherwise `confirmed`, as today. Reschedule keeps the current status (it never asks for a second deposit).
- **S6 — Client sees what to pay.** Confirmation and `/reserva/{token}` show amount, alias, the hold deadline and "Ya transferí". "Ya transferí" clears the hold (the slot stays taken) and notifies the professional. Assumption: no proof upload in v1; the client sends the receipt by WhatsApp.
- **S7 — Approve or reject in the agenda.** A pending booking shows "Seña pendiente" with Aprobar (→ `confirmed`) and Rechazar (→ `cancelled`, frees the slot). Unpaid holds expire by themselves (already handled lazily by the availability and agenda queries).
- **S8 — Settings.** The professional turns the deposit on in the profile: amount and alias (fields already in `UpdateProfileSchema`). Empty amount = no deposit.

## Tasks

| ID  | S#         | Task                                                                                      | Route  | Status                       |
| --- | ---------- | ----------------------------------------------------------------------------------------- | ------ | ---------------------------- |
| T1  | S2, S5     | `deposit-policy.ts` (`depositTerms`) + `initialState` returns pending + hold + amount     | inline | done (RED→GREEN, see commit) |
| T2  | S8         | Profile form: amount + alias                                                              | inline | pending                      |
| T3  | S6         | Public: deposit block on confirmation and `/reserva`, "Ya transferí" procedure + notice   | inline | pending                      |
| T4  | S1, S2, S7 | Agenda: "Seña pendiente" + approve / reject procedures, policy-checked                    | inline | pending                      |
| T5  | S5-S7      | e2e: book with deposit → report paid → approve                                            | inline | pending                      |
| T6  | S2, S3     | Shops: per-business approver (`Account.depositApprover`) + business alias. Waits on shops | —      | parked                       |

Deferred (not v1): receipt upload (Cloudinary, the `depositProof*` columns exist), Mercado Pago, deposit per service, WhatsApp message to the client on approval.

## Interview: must-ask questions

Short version of `docs/research/aesthetic-center-interview.md`. Ask these if time is short:

1. ¿Te piden turno por un servicio ("masajes el jueves") o por una persona ("con Ana")?
2. ¿Cuántas cabinas o camillas tienen? ¿Te quedó alguien libre sin cabina?
3. ¿Una clienta reserva varias cosas juntas? ¿Con una persona o con dos?
4. ¿Qué tan seguido te faltan sin avisar?
5. ¿Cobrás seña? ¿Cuánto, a qué alias y quién la controla?
6. ¿Pagás algo hoy por esto? ¿Cuánto pagarías?

## Log

- L1 (2026-11-29): "Dame las 12 preguntas más resumidas dame las que tenga que preguntar si o si. Osea hagámoslo más fácil si el kind es profesional y no shop, todo lo va a manejar la profesional independiente. Deja los permisos y quien ve la seña de forma que sea facil de cambiar. Esto va a variar entre negocio y negocio. La mayoría manejan un alias para todo el negocio y todo lo maneja la administradora del negocio. Creo que acá es más que cada empleada esta blanqueada y no es independiente. Los centros de estetica son más caros y blanquean a sus empleadas. En cambio las manicuras trabajan independientemente. No bloquees el desarrollo por estás preguntas, cuando vaya a las entrevistas ahí lo cambiamos si es necesario. Hazlo de forma escalable, extensible y mantenible, de forma que pueda cambiar e incluso cambiar entre negocio a negocio."
- L2: schema already has `pending_deposit`, `holdExpiresAt`, `Booking.deposit*`, `Professional.depositAmount/transferAlias`, `Account.holdMinutes` (default 30). Expired holds are already ignored by availability and agenda queries (ADR 0004), so no expiry cron is needed.
