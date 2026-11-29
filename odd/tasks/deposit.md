# Deposit (seña)

Objective: a business can ask for a deposit (transfer to an alias) before a public booking is confirmed. Branch `feat/deposit`. Delivery: ask-on-risk. Runner: Vitest (`pnpm test`, `pnpm test:integration`).

## Specs

- **S1 — Individual first, one person handles everything.** "si el kind es profesional y no shop, todo lo va a manejar la profesional independiente." For an `individual` account the professional sets the amount and alias, sees the deposit and approves or rejects it. No roles involved.
- **S2 — Who approves and who sees is easy to change, per business.** "Deja los permisos y quien ve la seña de forma que sea facil de cambiar. Esto va a variar entre negocio y negocio." Policy lives in ONE place (`packages/api/src/modules/deposit/deposit-policy.ts` + `capabilities.ts`), never in procedures or components.
- **S3 — Shops default: one business alias, the owner (admin) handles it.** "La mayoría manejan un alias para todo el negocio y todo lo maneja la administradora del negocio." Assumption: until shops ship, the shop default is the owner (`org:admin`); a per-business override is a shops task (T6).
- **S4 — Do not block on the interview.** "No bloquees el desarrollo por estás preguntas, cuando vaya a las entrevistas ahí lo cambiamos si es necesario."
- **S5 — Deposit on → booking starts pending.** When the deposit terms resolve (amount > 0 and an alias), a public booking starts `pending_deposit` with `holdExpiresAt = now + Account.holdMinutes` and a snapshot of the amount. Otherwise `confirmed`, as today. Reschedule keeps the current status (it never asks for a second deposit).
- **S6 — Client pays and uploads the receipt in the browser.** "La seña que sea en el navegador, como lo hice en Fulbbo, para eso están pagando, no tiene sentido que se salga de la app y le mandé el comprobante al WhatsApp." "Qué cuando suba la transferencia se haga una pantalla para subir el comprobante". After booking, the client sees amount, alias, the hold countdown and an upload screen (also reachable from `/reserva/{token}`, authorized by the booking token). A valid upload stores the Cloudinary `public_id` (never the URL), keeps the slot taken until the professional resolves it, and notifies the professional.
- **S9 — Proof card in the agenda.** "que al profesional le aparezca ese comprobante en la agenda como una card nueva seña." The agenda shows a "Nueva seña" card per booking with an uploaded receipt: client, service, time, amount and the receipt (private, short-lived URL), with Aprobar / Rechazar.
- **S10 — Prune receipts after 30 days.** "para que esto no deje comprobantes y se llene cloudinary, en Fulbbo implemente un cron que limpia los comprobantes de hace más de 30 dias". A daily cron deletes receipts uploaded more than 30 days ago from Cloudinary and clears the stored id.
- **S11 — Reuse Fulbbo, improved.** "Replica lo que ya se hizo en Fulbbo pero mejorarlo y adaptarlo a este proyecto. hazlo mantenible y escalable." Copy by module per ADR 0005, adapted to router → service → repository, `accountId` on every query, own tests here, no Fulbbo branding or copy.
- **S7 — Approve or reject in the agenda.** A pending booking shows "Seña pendiente" with Aprobar (→ `confirmed`) and Rechazar (→ `cancelled`, frees the slot). Unpaid holds expire by themselves (already handled lazily by the availability and agenda queries).
- **S8 — Settings.** The professional turns the deposit on in the profile: amount and alias (fields already in `UpdateProfileSchema`). Empty amount = no deposit.

## Design (S11: Fulbbo's flow, adapted and fixed)

Reference read from Fulbbo (read-only): server upload to Cloudinary `type: "authenticated"`, only the `public_id` stored, bytes served through an app proxy that re-checks access, prune cron deleting from Cloudinary first and then clearing the id. Improvements over Fulbbo, each one a requirement here:

- **D1 — Upload by booking token, id chosen by the server.** Route handler `POST /api/deposit-proof` (multipart: `token`, `file`). The client never sends a `public_id`. Each upload uses a fresh server-generated ID (`{folder}/deposit-proofs/{accountId}/{bookingId}/{randomHex}`) with `overwrite: false`, so a re-upload cannot replace the committed receipt before the database update succeeds. The upload runs outside the database transaction. The previous asset is deleted after commit; if the guarded update matches no row, the new asset is deleted instead. Cleanup failures are logged for follow-up in T4b.
- **D2 — Validation at the boundary.** Images only (jpeg, png, webp), magic bytes checked, HEIC rejected with a clear Spanish message, at most 4 MiB. Require a bounded `Content-Length` before parsing multipart (4 MiB plus multipart overhead), below Vercel's request cap. Rate-limited with the existing rate-limit module.
- **D3 — Upload only on a live pending booking, in one conditional update.** `status = 'pending_deposit' AND (holdExpiresAt IS NULL OR holdExpiresAt > now)`, scoped by booking ID, token, account and professional. A valid upload sets `depositProofPublicId`, `depositProofUploadedAt` and `holdExpiresAt = NULL`: the slot stays taken until the professional resolves it. Re-upload while pending replaces the file and never extends anything (Fulbbo extended the hold on every upload).
- **D4 — The professional views the receipt through a proxy.** `GET /api/deposit-proof/{bookingId}`: Clerk session, booking resolved in the session's account (never from client input), signed `authenticated` URL fetched server-side and streamed with `Cache-Control: private, no-store`. Clients cannot view receipts.
- **D5 — Approve and reject are single conditional updates.** Both require `status = 'pending_deposit'` in the `WHERE` (Fulbbo's reject checked in JS and raced). Approve → `confirmed`, `depositResolvedAt`. Reject → `cancelled`, `depositResolvedAt`, `depositRejectionReason` from a closed list (`not_received`, `wrong_amount`, `unreadable`, `other`), frees the slot and runs the existing cancellation hooks (waitlist). Zero rows → a Spanish `PRECONDITION_FAILED`. Who may resolve is decided by the deposit policy (S2), today the account's own professional.
- **D6 — "Nueva seña" list shows only live, proven bookings.** `pending_deposit`, proof uploaded, hold null or in the future, account-scoped, oldest proof first (Fulbbo listed expired holds).
- **D7 — Notice on upload.** The professional gets a "Nueva seña" push and history notice through the existing `tellBarber`-style path; a failed notice never fails the upload.
- **D8 — Prune cron.** `GET /api/cron/prune-deposit-proofs`, daily, `Bearer CRON_SECRET` failing closed like the existing crons. Rows with `depositProofPublicId` and `depositProofUploadedAt < now - 30 days`, any status, at most 500 per run, Cloudinary `delete_resources` in batches of 100 with `type: "authenticated"`; `deleted` and `not_found` both count as gone; only gone ids are cleared; a failed batch is retried next run. Also sweep authenticated assets under the deposit-proof folder older than 30 days that are no longer referenced by any booking (including moved proofs); failed immediate cleanup can leave assets with no row pointing to them. Returns counts.
- **D9 — No expiry cron.** Unpaid holds already free the slot lazily (L2).

## Tasks

| ID  | S#             | Task                                                                                      | Route  | Status                       |
| --- | -------------- | ----------------------------------------------------------------------------------------- | ------ | ---------------------------- |
| T1  | S2, S5         | `deposit-policy.ts` (`depositTerms`) + `initialState` returns pending + hold + amount     | inline | done (RED→GREEN, see commit) |
| T2  | S8             | Profile form: amount + alias                                                              | codex  | pending                      |
| T3  | S6, S11        | Public: instructions + countdown + receipt upload by booking token; professional notice   | codex  | pending                      |
| T4  | S1, S2, S7, S9 | Agenda: "Nueva seña" card with private receipt URL + approve / reject, policy-checked     | codex  | pending                      |
| T4b | S10            | Cron `prune-deposit-proofs`: delete receipts older than 30 days, clear the id             | codex  | pending                      |
| T5  | S5-S7          | e2e: book with deposit → upload receipt → approve                                         | inline | pending                      |
| T6  | S2, S3         | Shops: per-business approver (`Account.depositApprover`) + business alias. Waits on shops | —      | parked                       |

Deferred (not v1): Mercado Pago, deposit per service, WhatsApp message to the client on approval.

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
- L3 (2026-11-29): user, verbatim: "La seña que sea en el navegador, como lo hice en Fulbbo, para eso están pagando, no tiene sentido que se salga de la app y le mandé el comprobante al WhatsApp. Fíjate como se hizo en Fulbbo: en "../fulbito" Qué cuando suba la transferencia se haga una pantalla para subir el comprobante y que al profesional le aparezca ese comprobante en la agenda como una card nueva seña. Replica lo que ya se hizo en Fulbbo pero mejorarlo y adaptarlo a este proyecto. hazlo mantenible y escalable. Además para que esto no deje comprobantes y se llene cloudinary, en Fulbbo implemente un cron que limpia los comprobantes de hace más de 30 dias". S6 rewritten (receipt upload in the browser), S9-S11 added, T3/T4 reopened as Codex tasks, T4b added. Implementation delegated to Codex; the parent runs tests and commits.
- L4: root `CLAUDE.md` still forbade copying Fulbbo code although ADR 0005 allows it; fixed in 22e0ec6.
- L5 (2026-11-29): T2 wires the profile form through the existing tenant-scoped edit mutation; a blank deposit amount clears it. T3 adds the shared fresh/reopened reservation receipt UI, token-authorized multipart handler, authenticated Cloudinary storage, guarded proof write, and best-effort push/history notice. Rescheduling preserves a submitted receipt. Tests were written first; Vitest and signed-out browser verification remain for the parent. Before rollout, allowlist only `/api/deposit-proof` in Clerk middleware and generate/apply the `deposit_proof_uploaded` notification enum migration in `packages/db/migrations`; both paths were outside the approved edit surfaces.
- L6 (2026-11-29): T3 review follow-up. Bound multipart requests before parsing, staged a unique non-overwriting asset outside the database transaction, and used one scoped conditional update that returns the replaced ID. Cleanup runs after a definite commit or miss and logs failures; an ambiguous database response leaves the asset for T4b to reconcile. Migration 0025 and the exact public Clerk path are already in source. Added route, adapter, service and repository regressions; Vitest could not start in the sandbox (`spawn EPERM`).
