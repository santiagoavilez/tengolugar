# Production readiness audit — Tengo Lugar

Date: 2026-11-16 · Base: `main` @ `3565135` · Plan: [`PRODUCTION_READINESS_TENGOLUGAR.md`](./PRODUCTION_READINESS_TENGOLUGAR.md) · Backlog: [`READINESS_BACKLOG.md`](./READINESS_BACKLOG.md)

Static review of the repository plus the local baseline below. The live Supabase project, Vercel settings, Clerk dashboard and GitHub branch protection were **not** inspected: anything that depends on them is `UNVERIFIED` or `BLOCKED`.

## Verdict: CONDITIONAL

The invariants that cause irreversible damage hold: tenant isolation, no double booking, no duplicate reminders, cron auth. Launch is blocked by two operational P0s that need owner action, not code: **no verified backup/restore** (BACKUP-001) and **no error tracking or alerting** (OBS-001).

## Architecture (from the repo)

| Area | Evidence |
| --- | --- |
| Monorepo | pnpm 10.6.3 + Turbo, Node 22.14 (`.nvmrc`) |
| Web | Next.js 15 App Router, `apps/nextjs`; public pages `/`, `/[slug]`, `/reserva/[token]`, `/probar`, `/privacidad`, `/terminos`; panel `/agenda` |
| API | tRPC v11, `packages/api/src/modules/*` (router → service → repository) |
| DB | Postgres on Supabase (sa-east-1), Drizzle, SQL migrations in `packages/db/migrations`, forward-only |
| Auth | Clerk; tenant scoping in `professionalProcedure` (`packages/api/src/trpc.ts:159-189`) |
| Jobs | Vercel cron → `api/cron/booking-reminders`, `api/cron/reset-demo` (`apps/nextjs/vercel.json`) |
| Integrations | WhatsApp Cloud API (codes + reminders, flag `WHATSAPP_BOOKING_CODE`), Web Push (VAPID), Cloudinary, Google Maps |
| Webhooks | None inbound |
| Deploy | `deploy.yml`: migrate Supabase, then Vercel deploy hook (Git deploys off) |
| Analytics / error tracking | None |

Booking flow: `/[slug]` → `publicBooking.slots` (availability engine) → optional WhatsApp code (`phoneVerification`) → `publicBooking.create` (one transaction, EXCLUDE constraint) → private link `/reserva/[token]` → push/WhatsApp reminder the day before (cron) → cancel/reschedule by token.

## Baseline (2026-11-16, local, Windows)

| Command | Result |
| --- | --- |
| `pnpm typecheck` | PASS (10/10 tasks) |
| `pnpm test` | PASS (nextjs: 92 files, 563 tests; all packages green) |
| `pnpm audit --prod` | 7 advisories: 4 high, 3 moderate — see SEC-018 |
| `pnpm lint`, `pnpm build`, `pnpm test:integration`, `pnpm test:e2e` | Not run in this audit (CI runs all but e2e on PRs to `main`) |

## Findings

Status: PASS / FAIL / PARTIAL / UNVERIFIED / BLOCKED. Priority P0–P2.

### P0

| ID | Status | Risk | Evidence |
| --- | --- | --- | --- |
| BACKUP-001 | BLOCKED | No documented or tested backup/PITR/restore. A bad migration or deletion has no known recovery path. | No runbook in `docs/`; Supabase plan not inspected |
| OBS-001 | FAIL | No error tracking or alerting. A failing cron, booking error spike or DB outage is only visible if someone reads Vercel logs. | No sentry/otel/pino in any `package.json`; `api/cron/reset-demo/route.ts:20-22` |

### P1

| ID | Status | Risk | Evidence |
| --- | --- | --- | --- |
| SEC-001 | PARTIAL | With `WHATSAPP_BOOKING_CODE` off (current prod state), anyone can book under any phone; the 2-upcoming-per-phone cap lets an attacker block a victim from booking with that barber. | `public-booking.router.ts:36`, `public-booking.service.ts:105-108` |
| SEC-003 | FAIL | No CSP (incl. `frame-ancestors`), no explicit HSTS, no Permissions-Policy. | `apps/nextjs/next.config.js:19-31` |
| SEC-004 | PASS (fixed) | Production-critical vars are optional: `NEXT_PUBLIC_APP_URL` (without it every tRPC POST is 403), `CRON_SECRET` (reminders silently stop), Cloudinary, VAPID, WhatsApp creds when the flag is on. `packages/api` reads `process.env` directly, bypassing validation. | `apps/nextjs/src/env.ts:39-61`, `packages/api/src/lib/cloudinary-photos.ts:7-18` |
| SEC-018 | PASS (fixed) | Fixed: drizzle-orm 0.45.4. Note: drizzle ≥ 0.44 wraps Postgres errors in `DrizzleQueryError` (code under `cause`, handled by `lib/pg-errors.ts`) and puts query params in the message (cut by OBS-003). zod advisory not reachable (v4 engine; app uses v3 API). Original: vulnerable deps: `drizzle-orm <0.45.2` (identifier SQL injection; exploitable only if identifiers come from input — none found), `zod <4.6.6` (memory exhaustion validating oversized collections — reachable from public tRPC input), `postcss` (build-time only), `minimatch` (eslint only). | `pnpm audit --prod` |
| OBS-002 | PASS (fixed) | No `error.tsx` / `global-error.tsx`: server errors show Next's default page. | only `app/[slug]/not-found.tsx` exists |
| OBS-003 | PASS (fixed) | tRPC `onError` logs the full error incl. `cause`; Postgres `detail` can carry phones/names into logs. | `api/trpc/[trpc]/route.ts:34-36` |
| CI-001 | FAIL | Deploy fires the Vercel hook without checking the build. If it fails, prod runs old code on the new schema; no rollback doc. | `.github/workflows/deploy.yml:153-170` |
| CI-002 | FAIL | Playwright e2e never runs in CI. | `ci.yml` has no e2e step |
| BOOK-001 | PARTIAL | A retried public `create` after a lost response gets "slot taken" and the client loses the private link (token only returned once). No duplicate is created. | `public-booking.service.ts:340-368` |
| DB-003 | FAIL | No account deletion, client-data deletion or export (FKs are `RESTRICT`). Needed for data-subject requests under Ley 25.326. | `catalog.ts:22,72`; `clients.router.ts:18-30` |
| PRIV-001 | FAIL | Privacy page omits Meta/WhatsApp (receives client phone + name) and Google Maps. Legal text needs owner/legal review. | `app/privacidad/page.tsx:53-57`; `whatsapp-reminder-sender.ts:35-68` |

### P2

| ID | Status | Risk | Evidence |
| --- | --- | --- | --- |
| SEC-002 | PARTIAL | Anonymous waitlist join upserts by `(professional, phone)` without proof: can rename another's entry and redirect its push. | `waitlist.service.ts:114-152`, `waitlist.repository.ts:87-93` |
| SEC-005/006 | PARTIAL | Dev fallback prints phone + OTP (non-production only). | `whatsapp-code-sender.ts:18,82` |
| SEC-007 | PARTIAL | Upload size cap is client-only (formats are signed). | `photo-upload.ts:37-39` |
| SEC-008 | PARTIAL | tRPC origin allowlist accepts any `*.vercel.app` and missing Origin; mitigated by SameSite=Lax cookies. | `api/trpc/[trpc]/route.ts:14,25` |
| SEC-009 | PARTIAL | Rate limit keyed on `x-forwarded-for` (safe on Vercel only); public queries unlimited. | `rate-limit.service.ts:35-44` |
| BOOK-002 | FAIL | Barber-created appointments/blocks accept past dates and unbounded lengths. | `packages/db/src/schemas.ts:328-345`, `booking.service.ts:200-262` |
| BOOK-003 | PARTIAL | Schedule exceptions are not in the overlap constraint; a booking can land in an exception created concurrently. | `public-booking.service.ts:333` |
| DB-001 | FAIL | Missing indexes: `schedule_exception`, `weekly_schedule`, `booking(starts_at)` for the cross-account reminder cron, client-key lookups. Add after measuring. | `0000_base_schema.sql:125`, `booking-reminder.repository.ts:108-114` |
| DB-002 | PARTIAL | Unbounded lists: clients, client visits, waitlist, gallery. | `booking.repository.ts:326-356`, `waitlist.repository.ts:100-128` |
| DB-004 | PARTIAL | Migration runner sets no `lock_timeout`. | `packages/db/src/migrate.ts` |
| MSG-001 | PARTIAL | Push timeout releases the claim; a late-arriving push plus WhatsApp can double-notify. | `web-push-sender.ts:44-68`, `booking-reminder.service.ts:206-213` |
| MSG-002 | UNVERIFIED | Cron route has no `maxDuration`; a large WhatsApp backlog may hit the function limit (Vercel does not retry crons). | `api/cron/booking-reminders/route.ts` |
| CI-003/004 | PARTIAL | Actions pinned by tag, no `permissions:` in `ci.yml`/`deploy.yml`; no Dependabot/Renovate. | `.github/workflows/*` |
| SEO-001/002 | PARTIAL | No sitemap; `/sign-in` indexable; `/agenda` blocked only by robots.txt. | `app/robots.ts:10` |

### PASS (evidence of the invariants)

| ID | Control | Evidence |
| --- | --- | --- |
| SEC-010/011 | Tenant scoping server-side; no IDOR/BOLA in barber procedures | `trpc.ts:159-189`; owner-filtered writes, e.g. `booking.repository.ts:207-213` |
| SEC-012 | Public responses expose no other client's data; cancel/reschedule by 32-byte token | `public-booking.service.ts:389-418` |
| SEC-013 | OTP: scrypt hash, 5 attempts, 10 min TTL, constant-time compare, per-phone and per-IP caps | `phone-verification.service.ts:155` |
| SEC-014 | Cron auth: `timingSafeEqual`, refuses all calls when `CRON_SECRET` is unset | `apps/nextjs/src/lib/cron-auth.ts:14-20` |
| SEC-015 | Cloudinary signature scoped to the user's folder; attach/destroy check prefix | `photo-upload.ts:70-86` |
| SEC-016/017 | No inbound webhooks; no committed secrets | repo grep |
| BOOK-005 | No double booking: `EXCLUDE USING gist` per professional; 10 concurrent inserts → exactly one wins | `migrations/0001_booking_no_overlap.sql:6-8`; `booking-no-overlap.integration.test.ts:100` |
| BOOK-006..010 | Server-side price/duration/window; atomic reschedule; idempotent cancel; transitions in WHERE clauses; `timestamptz` + per-account tz, DST test | see backlog source notes |
| DB-005/006 | `accountId` + composite FKs on every table; pooler `prepare:false`, statement/lock timeouts | `packages/db/src/client.ts:44-56` |
| MSG-003..007 | Reminder claim before send (no duplicates on parallel cron); skips cancelled/past; notifications never break a booking; masked phones in logs | `booking-reminder.repository.ts:445-463`; `public-booking.service.ts:109-147` |
| PRIV-002 | Only cookieless Vercel Web Analytics and Speed Insights (2026-11-18), no session replay → no consent banner needed today | `app/layout.tsx` |
| CI-006 | E2E covers book → view → cancel, slot conflict, reschedule, auth redirect (local only) | `apps/nextjs/e2e/*.spec.ts` |

## Not covered

PERF (Web Vitals, bundle) and A11Y were not measured: no RUM and no Lighthouse run. ANALYTICS is `NOT_APPLICABLE` until a tool is chosen. Live DB plans (`EXPLAIN`) not run.
