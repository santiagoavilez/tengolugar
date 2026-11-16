# Production readiness backlog — Tengo Lugar

Ordered by risk, then dependency. Evidence for each ID is in [`READINESS_AUDIT.md`](./READINESS_AUDIT.md). Effort: S < 2 h, M ≤ 1 day, L > 1 day.

| # | ID | Pri | Work | Effort | Depends on | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | BACKUP-001 | P0 | Confirm the Supabase plan's daily backups/PITR and retention; restore once into a throwaway project; write `OPERATIONS_RUNBOOK.md` (restore, rollback, incidents) with the observed RPO/RTO | M | — | DONE (PR #64: daily encrypted `pg_dump` with a restore check, `.github/workflows/db-backup.yml`; first run restored 22 migrations / 3 accounts / 202 bookings; restore steps in `OPERATIONS_RUNBOOK.md`, "Database backups") |
| 2 | OBS-001 | P0 | Add error tracking (Sentry free tier is the candidate) for server, client and cron, with PII scrubbing; alert on cron failure and error spikes | M | Owner: create the Sentry account, set the DSN in Vercel and the alerts (README, "Error tracking") | CODE DONE (branch `chore/sentry`; `lib/__tests__/sentry-scrub.test.ts`) |
| 3 | SEC-004 | P1 | Require `NEXT_PUBLIC_APP_URL`, `CRON_SECRET` and Cloudinary in production; WhatsApp creds when the flag is on (`packages/api` still reads `process.env` directly: follow-up) | S | — | DONE (branch `chore/production-readiness`; `apps/nextjs/src/__tests__/env.test.ts`) |
| 4 | SEC-018 | P1 | `drizzle-orm` 0.43.1 → 0.45.4. `zod`: not upgraded — the advisory is in the v4 engine (`$ZodArray`); the app uses the v3 API only (no `zod/v4` import) and its one array input is capped (`.max(70)`). Migrating to zod 4 is a separate task | S | — | DONE (drizzle); zod NOT_APPLICABLE |
| 5 | OBS-002/003 | P1 | `app/error.tsx` + `app/global-error.tsx`; tRPC logs only 5xx as `{ path, code, message, pgCode }` without query params (`lib/trpc-error-log.ts`) | S | — | DONE (branch `chore/production-readiness`) |
| 6 | CI-001 | P1 | Deploy: wait for the Vercel deployment result and fail the workflow on error; document rollback (Vercel "Promote previous" + forward-fix migrations) | M | Owner: create the `VERCEL_TOKEN` repository secret (OPERATIONS_RUNBOOK.md, Deploy) | CODE DONE (branch `chore/sentry`) |
| 7 | SEC-003 | P1 | Add HSTS, Permissions-Policy and `frame-ancestors 'none'`; CSP in report-only first (Clerk, Cloudinary, Google Maps origins) | M | Owner: after about two weeks of Sentry CSP reports, switch the report-only policy to enforced (OPERATIONS_RUNBOOK.md, Security headers) | CODE DONE (branch `chore/sentry`; `lib/__tests__/security-headers.test.ts`) |
| 8 | SEC-001 | P1 | Turn `WHATSAPP_BOOKING_CODE` on in production, or accept the risk explicitly | S | Owner: Meta templates, phone number and permanent token | RISK ACCEPTED (2026-11-16, owner: no barbers or bookings yet). Launch blocker: must be ON before the first real barber is onboarded |
| 9 | PRIV-001 | P1 | Add Meta/WhatsApp and Google Maps to the privacy page provider list | S | Legal/owner review of text | CODE DONE (branch feat/booking-retry-token: "Proveedores" section lists Clerk/Cloudflare, Vercel, Supabase, Cloudinary, Meta (WhatsApp), Google Maps, Sentry and browser push services; `apps/nextjs/src/__tests__/legal-pages.test.tsx`). Text still needs legal review |
| 10 | DB-003 | P1 | Support data-subject requests: delete/export a client's data and an account (at least a documented manual SQL procedure) | M–L | Legal review of the retention policy; prioritization | DEFERRED (self-service export/deletion not implemented; retention policy v0.1 draft `docs/policies/data-retention-policy-draft.md`, pending legal review; manual procedure `docs/policies/privacy-requests-procedure.md`) |
| 11 | BOOK-001 | P1 | On create conflict, if the same proven phone already holds that exact slot, return the existing booking token instead of "slot taken" | M | — | DONE (branch feat/booking-retry-token; packages/api/src/modules/public-booking/__tests__/public-booking.service.test.ts) |
| 12 | CI-002 | P1 | Run Playwright e2e in CI on PRs to `main` (minutes budget: 2000/month) | M | Clerk test instance secrets | DEFERRED (2026-11-16, owner: ~7 min per merge is too costly for the 2000 min/month budget; e2e keep running locally before each PR to `main`. Cheap option if needed: a manual `workflow_dispatch` run before big releases) |
| 13 | DB-001 | P2 | Measure, then index `schedule_exception(professional_id, starts_at)`, `booking(starts_at)` for the reminder cron | S | `EXPLAIN` on prod-like data | CODE DONE (branch feat/booking-retry-token; packages/db/src/schema/reminder-indexes.test.ts) |
| 14 | MSG-002 | P2 | Set `maxDuration` on the reminders cron and verify the plan limit | S | Vercel plan | CODE DONE (branch feat/booking-retry-token; apps/nextjs/src/app/api/cron/booking-reminders/__tests__/route.test.ts) |
| 15 | MSG-001 | P2 | Treat push timeout as unconfirmed (keep claim), like WhatsApp | S | — | CODE DONE (branch feat/booking-retry-token; packages/api/src/modules/booking-reminder/__tests__/booking-reminder.whatsapp.test.ts) |
| 16 | BOOK-002 | P2 | Reject past dates / cap length for barber-created bookings (product call: should barbers back-fill past visits?) | S | Product decision | DECISION |
| 17 | SEC-002 | P2 | Require phone proof (or only fill empty fields) on waitlist join | S | — | TODO |
| 18 | DB-004 | P2 | `SET lock_timeout` in the migration runner | S | — | DONE (5s, session-level on the runner connection; integration test holds a lock and expects 55P03) |
| 19 | CI-003/004 | P2 | `permissions: contents: read` in workflows; Dependabot for npm + actions | S | — | TODO |
| 20 | SEO-001/002 | P2 | `sitemap.ts` of active barber pages; `noindex` on `/sign-in` and `/agenda` | S | — | TODO |
| 21 | DB-002, BOOK-003, SEC-007/008/009 | P2 | Pagination for clients/waitlist; exceptions in the overlap guard; server upload cap; tighter origin allowlist | M | — | TODO |
| 22 | OBS-004 | P3 | Product analytics with Microsoft Clarity (heatmaps, session recordings), last step of the production rollout: strict masking (no client phones or names), CSP origins, provider listed on the privacy page | S | PRIV-001 | TODO |
| 23 | BOOK-004 | P2 | `findActiveSlotBooking` (BOOK-001 retry recovery) accepts expired `pending_deposit` holds: in the exclusion-race path a proven phone can get back the token of its own expired hold and see a false success (no cross-phone leak). Require a live hold (`holdExpiresAt` null or after `now`) and add an integration case. Flagged by the Gentle AI review of 94686a3 | S | Deposits (slice 5) going live | TODO |
| 24 | MSG-003 | P3 | Count unconfirmed push timeouts in the reminders cron summary (today only logged, so a hanging push provider is invisible in `{ sent, dropped, failed }`). Flagged by the Gentle AI review of MSG-001 | S | — | TODO |

## Launch gate

Production is recommended once #1 and #2 are `DONE` (or the owner accepts their risk in writing) and #3–#5 are merged. Everything else can follow launch.

Before the first real barber is onboarded, SEC-001 must be `DONE` (`WHATSAPP_BOOKING_CODE` on in production): its risk is accepted only while nobody uses the product.
