# Abuse limits on the public endpoints

Objective: a script cannot flood a barber's agenda, the waitlist, the reminder devices or the demo entry from one address (ADR 0006 launch item 2). Branch `feat/abuse-limits` (from `main`). Delivery: `single-pr`. Test runner: Vitest (unit + integration on Postgres 5433), Playwright e2e.

## Specs

- S1. Every public mutation is limited per IP: `publicBooking.create`, `publicBooking.cancel`, `waitlist.join`, `bookingReminder.subscribe`, `bookingReminder.unsubscribe` and `demo.startSession`. Over the limit: `TOO_MANY_REQUESTS` "Demasiados intentos. Probá de nuevo más tarde.", shown as-is by the pages; the service is not reached.
- S2. Counters live in a Postgres table with a fixed window (user decision, L2): no new service or dependency.
- S3. Assumption (not asked by the user): limits are per hour and generous (20, reminders 30) because carrier NAT puts many clients behind one address. Public queries are not limited.
- S4. User decision (see L8 and L9): a counter that cannot be written refuses the request with `SERVICE_UNAVAILABLE` and is logged; counters older than a day are purged daily, before and independently of the reminders.

## Tasks

| ID  | Specs | Route                        | Status        | Commit  |
| --- | ----- | ---------------------------- | ------------- | ------- |
| T1  | S1-S4 | inline (Risk: items 1 and 2) | done, see log | 105b466 + L5 fix |

## Log

- L1 (2026-11-11, user): "continuemos con la demo de la landing, con los follow ups pendientes". Open demo follow-ups at that point: rate limit on public endpoints incl. `demo.startSession`; the demo user in Clerk production (blocked on the domain, owner's task); `landing.spec.ts` never ran (ran and passed today).
- L2 (2026-11-11, user): asked "Que diferencia hay entre tabla de postgres con ventana fija a upstash", then "dale con postgres". Upstash stays the alternative if hostile traffic shows up or Redis is needed for something else; the service depends on a two-method port so the store can be swapped.
- L3: `rate_limit` is the first table without `accountId` (it is written before any barber is resolved and holds no tenant data). `packages/db/CLAUDE.md` said "No exceptions"; the rule now names this single exception and `schema.test.ts` pins the table's columns. Confirmed by the user on 2026-11-11 ("dale push y pr con excepcion").
- L4: known limits, accepted: a fixed window allows up to twice the limit across a window change; an IPv6 visitor can rotate addresses inside their prefix; local development and e2e all come from one address (e2e truncates the table in its global setup).
- L5 (2026-11-11): independent verifier (read-only) over 105b466: S2-S4 PASS, S1 PARTIAL. Blocker fixed in the next commit: the booking form, the cancel button on `/reserva/{token}` and the reminder's "Desactivar" replaced the limit's message with a generic one; they now show it (one web test each). Also applied: an empty `x-forwarded-for` counts as no address; router tests queue the over-limit answers instead of resetting the mock. Not applied (advisories): no test pins the numbers in `RATE_LIMITS`; `rate_limit` has no row level security, like every other table; the privacy page does not mention that the visitor's IP is kept for up to a day (owner's call). Suites observed by the verifier: api 326, db 126, integration 32 + 97.
- L6 (2026-11-11): Codex read-only adversarial review over 9ccaa82..ff95825 (the user asked for Codex instead of the native Gentle AI reviewers): approve with advisories, no blockers. Advisories: the first `x-forwarded-for` value is trusted without a proxy boundary in code (checked against Vercel docs "Request headers", updated 2025-12-13: Vercel overwrites the header and does not forward external IPs; a client value is kept only with the Enterprise trusted proxy), and the key is the raw IP with no storage cap besides the daily purge. On ff95825: integration 32 + 97 and e2e public-booking, waitlist, reminders and landing (10) pass. The native Gentle AI review was not started.
- L7 (2026-11-11): the user then granted the native Gentle AI review too (lineage review-a15384a86b30c1b7, lenses risk, resilience, reliability) over 9ccaa82..2b57023: approved and acknowledged, authority burned, 8 non-blocking advisories. Applied: `context.test.ts` pins that the forwarded address reaches `ctx.ip`. Not applied, later work: no log reveals a deployment running on the shared `unknown` key; the route handler passing `req.headers` is proved only by the e2e run (counters `bookingCreate:::1`), not by a test; the waitlist form, reminder subscribe and demo entry show the message through `errorMessage` but no test asserts it; the e2e suite shares one address and one hourly budget per run.
- L8 (2026-11-11): second Gentle AI native review (lineage review-41776ff96a5fa8fc, reliability) over 2b57023..5852465: approved and acknowledged; one suggestion not applied (assert an empty `x-forwarded-for` gives a null ip at the context level). PR #42 opened.
- L9 (2026-11-11, user): after a Codex adversarial review of PR #42 (verdict needs-attention: the fail-open path disables every limit when the counter cannot be written; the purge was skipped whenever the reminders failed), "arregla todos los hallazgos con codex rescue con gpt 6 astra, quiero asegurarme de que esta pr sea segura". S4 rewritten: the limiter now fails closed and the purge runs first in the cron.
