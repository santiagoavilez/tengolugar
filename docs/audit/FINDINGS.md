# Phase 0 findings

Tengo Lugar is a managed booking product for appointment-based professionals. This assessment assumes early beta with limited operator capacity; it does not infer actual traffic or provider settings. **Verdict: keep the repository private, review the handoff, then address telemetry redaction first.** A P0 gate can be unverified without an active incident. Findings are not task status; click the ID for the canonical work item.

### P0 · [SEC-003](BACKLOG.md#sec-003) — Booking-link credentials are not scrubbed from Sentry paths

- **Confidence:** Confirmed in source; live transmission and impact are not established.
- **Evidence:** `apps/nextjs/src/lib/sentry.ts` wires `beforeSend`; `sentry-scrub.ts:12–21` drops query text but retains the URL path and non-console breadcrumbs. `packages/api/src/modules/public-booking/public-booking.router.ts:90–104` uses the booking token as bearer authority. `analytics-url.ts:2–5` already redacts the path for another analytics channel. Separately, `public-booking.service.ts:184–187,531` logs the notification error object and passes customer text to notification persistence.
- **Impact / smallest next move:** If captured, an active booking credential reaches another system; raw DB exceptions can carry personal data. Tighten the existing scrubber and use structured, non-sensitive failure logs.
- **Effort / dependencies:** M; synthetic data, no provider access needed to start.
- **Acceptance:** Synthetic path/query tokens, URL breadcrumbs and exception/log payloads contain no credentials or customer text; documented redaction coverage before publication.

### P0 · [SEC-001](BACKLOG.md#sec-001) — Publication scope has not passed a secret and artifact review

- **Confidence:** Open gate, not evidence of exposure.
- **Evidence:** `git ls-files -- '.env*'` found only `.env.example`; bounded HEAD commit/filename and high-signal text checks were not a full scanner run. `.github/workflows/db-backup.yml:69–78` declares an encrypted backup artifact: source rights and artifact exposure are separate controls.
- **Impact / smallest next move:** Historical refs, embedded secrets, fixtures, binary assets and existing CI artifacts may escape a filename scan. Inventory them before visibility changes.
- **Effort / dependencies:** M; release scope, scanner, owner for credentials/artifacts.
- **Acceptance:** Record redacted coverage and dispositions for intended tree/history/refs/assets/artifacts; remediate confirmed problems only with authorization.

### P0 · [TEN-001](BACKLOG.md#ten-001) — Tenant and role isolation are not verified across all boundaries

- **Confidence:** Existing controls; verification gap, not a demonstrated cross-tenant disclosure.
- **Evidence:** `packages/api/src/trpc.ts:131–156,216–245` separates Clerk capability gating from the individual resolver. `packages/db/src/__tests__/integration/account-constraints.integration.test.ts` and `packages/api/src/modules/public-booking/__tests__/public-booking.repository.integration.test.ts` are existing DB evidence surfaces. Deposit proof handlers are separate from tRPC and need their own checks.
- **Impact / smallest next move:** Composite foreign keys defend relationships but cannot prove read authorization, role revocation, privileged DB access or file delivery scope.
- **Effort / dependencies:** L; QA-001 integration prerequisites; shop activation is out of current scope.
- **Acceptance:** Two-tenant negative matrix across RPC, file routes, admin, jobs and read projections, recording areas with no implemented shop behavior.
- **Update 2026-12-03:** The static [tenant isolation inventory](TENANT_ISOLATION.md) found no cross-tenant path (47 boundaries: 42 OK, 2 GAP, 3 NEEDS-DECISION). New items: TEN-003, TEN-004, TEN-005 below.

### P0 · [SEC-002](BACKLOG.md#sec-002) — Application security release review is incomplete

- **Confidence:** Open verification gate, not an advisory or production vulnerability assertion.
- **Evidence:** `apps/nextjs/src/middleware.ts` and REST handlers define different public/private boundaries; `docs/production/OPERATIONS_RUNBOOK.md` records report-only CSP; package manifests and `pnpm-lock.yaml` specify dependencies but not current exploitability.
- **Impact / smallest next move:** Unverified boundary assumptions can fail after feature or provider changes, and report-only CSP is not enforcement. Keep specialized fixes with owning slices.
- **Effort / dependencies:** L; coordinate TEN-001, SEC-003, MSG-001, PAY-001 and BOOK-003.
- **Acceptance:** Complete the boundary and advisory applicability matrix; demonstrate rejection paths without live data, and disposition remaining release blockers.

### P0 · [BOOK-001](BACKLOG.md#book-001) — Booking safety rests on a DB invariant plus application transitions

- **Confidence:** No checkout regression established; concurrency re-verification gate.
- **Evidence:** `packages/db/migrations/0001_booking_no_overlap.sql:6` excludes live-status overlaps using half-open ranges. `packages/db/src/__tests__/integration/booking-no-overlap.integration.test.ts` and the API public-booking, schedule and deposit integration tests target different pieces. `apps/nextjs/src/app/api/cron/deposit-holds/route.ts` now operates alongside booking rules.
- **Impact / smallest next move:** The final DB guard prevents overlapping active rows, but does not itself decide when holds expire, who can reschedule, or how stale availability and schedule edits interact.
- **Effort / dependencies:** M; disposable PostgreSQL setup under QA-001.
- **Acceptance:** Run existing named DB tests, then cover any missing race combinations, repeat requests, adjacent slots, expiry and time-zone boundaries; preserve the constraint unless replacement is proven.

### P0 · [OSS-001](BACKLOG.md#oss-001) — No publication license or rights clearance recorded

- **Confidence:** Governance blocker, not a legal conclusion.
- **Evidence:** `package.json` is private and `UNLICENSED`; `git ls-files -- 'LICENSE*' 'NOTICE*' 'COPYING*'` found none. Existing ADRs 0001 and 0005 record copied code provenance and reuse policy; they do not attest redistribution rights.
- **Impact / smallest next move:** Publishing before code/assets/terms and third-party archives are cleared may disclose material outside the authorized scope.
- **Effort / dependencies:** M; owner and qualified rights review, SEC-001.
- **Acceptance:** Founder approves exact scope/license/visibility only after rights documentation and evidence of all release gates.

### P1 · [MET-001](BACKLOG.md#met-001) — Attendance is labelled as cash; monthly and day/week status sets differ

- **Confidence:** Confirmed in source; no financial totals or customer data inspected.
- **Evidence:** `booking.service.ts:145–175,518–532` counts completed price as collected and can fill missing snapshots with current service price; `apps/nextjs/src/app/agenda/_components/income-summary.tsx:17–21` labels it `Cobrado`. `booking.repository.ts:196–207,438–461` includes live holds in day results but excludes them from month attendance input; the week sums days (`week-agenda-container.tsx:205–212`).
- **Impact / smallest next move:** A completed appointment does not prove payment. The same live hold can contribute to day/week expected totals and not month.
- **Effort / dependencies:** M; founder-approved definitions; QA-001 integration prerequisites.
- **Acceptance:** Use one documented status/price semantics across views or clearly distinguish metrics. Test hold, completed-unpaid, no-show, legacy null, timezone and tenant boundaries without double-counting deposits.

### P1 · [DB-003](BACKLOG.md#db-003) — Manual privacy runbook predates deposit receipts and WhatsApp send records

- **Confidence:** Confirmed documentation gap; no live requests, exports or deletion attempted.
- **Evidence:** `docs/policies/privacy-requests-procedure.md` §§4–6 says Cloudinary stores only photos. `public-booking.service.ts:682–745` handles private receipt uploads and `packages/db/migrations/0033_whatsapp_message.sql` adds messaging metadata.
- **Impact / smallest next move:** A manual export or deletion can omit new records or remote receipts. The demo is intentionally shared (`docs/features/demo.md`); phone masking does not make arbitrary visitor names/notes safe.
- **Effort / dependencies:** M; privacy policy decision, SEC-003 hygiene; no retention automation now.
- **Acceptance:** Synthetic intake-to-disposition dry-run covers access/identity, storage, ledger, demo, backup/restore and exceptions. Confirm legal/policy deadlines and rights separately.

### P1 · [MSG-001](BACKLOG.md#msg-001) — Disabling the booking-code requirement is not a send kill switch

- **Confidence:** Confirmed wiring; depends on credentials and reachable runtime, not observed provider traffic.
- **Evidence:** `public-booking.router.ts:35–46,65–73` applies `WHATSAPP_BOOKING_CODE` to the requirement but exposes `requestCode` separately; `public-booking.service.ts:403–409,433–445` distinguishes sending from the booking gate. `whatsapp-message.repository.ts:9–34` records usage, not provider settlement or inbound consent evidence.
- **Impact / smallest next move:** Owner may expect outbound OTP spend to stop when turning off required verification. Keep rate limits and clarify the actual policy instead of assuming a global switch exists.
- **Effort / dependencies:** M; owner confirms mode semantics and provider posture; SEC-003 for logs.
- **Acceptance:** Show intended off/free behavior with stubbed provider and credentials present; verify retry/idempotency/window/consent and reconcile estimated spend without live test sends.

### P1 · [PRC-001](BACKLOG.md#prc-001) — Published offer, trial/access mechanics and proposed tiers are different

- **Confidence:** Confirmed discrepancy between sources; no offer changed.
- **Evidence:** `apps/nextjs/src/lib/site.ts:11–25` and landing pricing component present trial, manual payment and founder terms. `packages/db/src/access-rules.ts`, `packages/api/src/trpc.ts` and `gallery.service.ts:11,43` implement date/status gating and a shared gallery cap, not the handoff's versioned tiers.
- **Impact / smallest next move:** Treating the proposed Free quota as shipped might silently contradict existing promises or change access.
- **Effort / dependencies:** M; founder-approved commercial wording and counting policy, MET-002.
- **Acceptance:** Scope reconciled copy and measurement-only beta behavior, then document access, rollover, exceptions and downgrade continuity before considering changes.

### P1 · [OPS-002](BACKLOG.md#ops-002) — Restore evidence is historical and deploy observation is not commit-bound

- **Confidence:** Source-level deployment assurance gap; branch protection, secrets and live runs not checked.
- **Evidence:** `docs/production/OPERATIONS_RUNBOOK.md` rehearsal log predates receipt/cancellation migrations. `.github/workflows/ci.yml:11–17` runs PR/merge-group/manual checks; `.github/workflows/deploy.yml:7–15,49–86` can migrate on main/dispatch and select deployment by creation time, not matching commit in that lookup.
- **Impact / smallest next move:** An available backup is not current recovery proof; an unrelated deployment can weaken the claim that this migrated revision built and deployed.
- **Effort / dependencies:** M; owner evidence and authorized staging rehearsal.
- **Acceptance:** Record exact ref-to-migration-to-deployment evidence, required branch settings, and observed recovery from a recent compatible backup; document storage and rollback.

### P1 · [QA-001](BACKLOG.md#qa-001) — The runtime baseline is unproven on this snapshot

- **Confidence:** Explicit execution deferral; no failure implied.
- **Evidence:** Root `package.json`, `.github/workflows/ci.yml` and `docs/audit/VALIDATION.md` enumerate real commands. `packages/db/src/testing/harness.ts` drops schemas; `guard.ts` checks host names, not the identity of a tunneled server.
- **Impact / smallest next move:** The wrong environment may be destructive, and a static audit cannot certify code runs.
- **Effort / dependencies:** M; Claude and isolated local/test prerequisites.
- **Acceptance:** Complete or explicitly disposition baseline rows with actual redacted results on the audited ref.

### P2 · [TEN-003](BACKLOG.md#ten-003) — Tenant isolation has no database-level backstop

- **Confidence:** Confirmed in source; production role verified (`postgres`, `rolbypassrls = true`).
- **Evidence (at audit time; since fixed):** No `CREATE POLICY` or `ENABLE ROW LEVEL SECURITY` in `packages/db/migrations/` (RLS has since been versioned in `0034`, with no policies); every request uses the single `POSTGRES_URL` connection (`packages/db/src/client.ts:22`). See [inventory](TENANT_ISOLATION.md#data-store-caches-exports).
- **Impact / smallest next move:** One missing filter or a leaked privileged connection string reaches every tenant. Record the runtime role first, then decide on a least-privilege role or RLS.
- **Effort / dependencies:** M; owner access to Supabase role settings.
- **Acceptance:** Documented role and privileges plus an explicit decision; no migration before it.

### P2 · [TEN-004](BACKLOG.md#ten-004) — No test pins that shop accounts are excluded from the individual resolver

- **Confidence:** Confirmed test gap; current code filters correctly.
- **Evidence:** `account.repository.ts:55–60` requires `kind = individual`; `account.repository.integration.test.ts` has no shop-account case.
- **Impact / smallest next move:** Dropping that filter would give a shop member a professional context with no role check. Add one integration case.
- **Effort / dependencies:** S; QA-001 integration prerequisites.
- **Acceptance:** A caller-owned shop account resolves `null`, and the test fails when the `kind` condition is removed.

### P3 · [TEN-005](BACKLOG.md#ten-005) — Low-severity ownership edges in photos, demo reset and onboarding draft

- **Confidence:** Confirmed in source; Cloudinary path handling not verified.
- **Evidence:** `account.service.ts:103,207` and `gallery.service.ts:36` check ownership with `startsWith` and accept `..` segments; `demo.repository.ts:39–74` deletes accounts owned by `DEMO_CLERK_USER_ID`; `apps/nextjs/src/lib/onboarding-draft.ts:10` uses one key per browser.
- **Impact / smallest next move:** Misconfiguration or a shared device, not a remote attack, is needed for each. Reject `..` segments, guard the demo reset by slug, key the draft per user.
- **Effort / dependencies:** S; none.
- **Acceptance:** Each edge closed with a unit test.

## Scoped observations, not new defects

- Transfer deposits, hold expiry, manual proof review and cleanup exist. Mercado Pago OAuth, checkout and inbound webhook are not evidenced **on this branch**; the feature record mentions a separate branch. Keep PAY-001 verification separate from PAY-002 design. Do not claim either live provider readiness or absence in other refs.
- Shop identity and roles have groundwork, not the complete staff journey. The next decisions are TEN-002, not a schema rewrite. Public content and retention choices belong to BOOK-003 and DB-003; bounded performance work belongs to OPS-001.
- Phase 0 did not perform live traffic tests, dependency advisory resolution, production/account inspection, exhaustive security analysis, exhaustive history scan, external licensing review, restore or load testing. No removal or refactor is justified by this static pass alone. See [inventory](INVENTORY.md), [session evidence](sessions/2026-12-03-01.md) and [validation](VALIDATION.md).
