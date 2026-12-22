# Canonical audit backlog

This is the only current audit task state. Historical [production readiness backlog](../production/READINESS_BACKLOG.md) and [feature records](../../odd/tasks/) retain their original dates, outcomes and IDs. Updated 2026-12-06. Priorities: P0 = security/publication gate, P1 = high impact, P2 = improvement, P3 = optional. Effort: S = focused change, M = one slice or bounded review, L = multiple slices or evidence sources. States: TODO, IN_PROGRESS, BLOCKED, REVIEW, DONE, DEFERRED. Commands below are for subsequent authorized work, not results.

Start with [AUD-000](#aud-000), then [SEC-003](#sec-003). See [FINDINGS.md](FINDINGS.md) for observed evidence and [VALIDATION.md](VALIDATION.md) for execution constraints. No follow-up implementation is authorized by this file.

<a id="aud-000"></a>

### AUD-000 — Review the Phase 0 handoff

- **State / priority / effort:** REVIEW / P1 / S
- **Relevant files:** `docs/audit/`, `docs/architecture/`, `docs/adr/`, `docs/product/`
- **Dependencies:** None
- **Risk:** Static findings mistaken for live results.
- **Acceptance:** Founder reviews audit boundaries, evidence and priorities; record sign-off or corrections. Implementation starts only after scope review.
- **Validation:** git status --short; git diff --check (plus structural readback of untracked Markdown).

<a id="sec-003"></a>

### SEC-003 — Remove booking credentials and personal data from telemetry

- **State / priority / effort:** REVIEW / P0 / M
- **Relevant files:** `apps/nextjs/src/lib/sentry-scrub.ts`, `apps/nextjs/src/lib/analytics-url.ts`, `packages/api/src/modules/public-booking/public-booking.service.ts`
- **Dependencies:** AUD-000; use synthetic inputs, no provider credentials needed to begin
- **Risk:** Conditional submission of bearer credentials; over-scrubbing could remove diagnostic context. No live exposure established.
- **Acceptance:** Booking tokens are absent from event URLs, retained breadcrumbs and request errors; structured notification failure log excludes raw exception details with customer data. Check replay/session tools separately before adoption.
- **Validation:** pnpm --filter @acme/nextjs test; pnpm --filter @acme/api test. Later inspect synthetic staging event only with approval.
- **Evidence:** Synthetic regression tests cover booking-token paths, phone redaction in request errors, retained breadcrumbs and notification-failure logs. Source now replaces token segments with `[token]`, removes phone/email patterns and sensitive breadcrumb fields, and logs only notice kind plus exception class. Runtime validation was not run; Claude owns the named test suites.

<a id="sec-001"></a>

### SEC-001 — Scan intended publication scope without disclosing secrets

- **State / priority / effort:** DONE / P0 / M (owner dispositions 2026-12-22)
- **Relevant files:** `Tracked/untracked publish candidates`, `intended refs and artifacts`, `.gitignore`, `.env.example`, `.github/workflows/`
- **Dependencies:** AUD-000; scanner and exact publication scope for full closure
- **Risk:** Filename-only checks miss embedded values, renamed files and binary assets; remediation and publication need separate authorization.
- **Acceptance:** Record branch/tag/history/tree/artifact coverage, tool version, redacted counts and disposition. If a credential is confirmed, restrict access and obtain owner-approved revocation/rotation; do not assume history cleanup fixes exposure.
- **Validation:** git ls-files -- '.env*' ':(glob)**/.env*'; approved scanner in redacted mode (record exact command/options before running).
- **Evidence:** [Redacted scan](SECRET_SCAN.md) covered the working tree and 295 reachable local commits. No credential confirmed in Git; credential material in the ignored local dotenv did not match other scanned text. Owner review of historical candidates, possible personal data, images and release/CI artifacts remains a publication gate.
- **Evidence (2026-12-14):** Owner decided to publish this repository with its existing history. [Gitleaks 8.30.1](SECRET_SCAN.md#gitleaks-2026-12-14) found no credential: 6 findings over 395 local commits (5 on `origin/main`), all placeholders or test fixtures, recorded in `.gitleaksignore`. Remaining: owner review of the email-like and phone-like history rows, images and release/CI artifacts.
- **Evidence (2026-12-14, owner and artifacts):** Owner approved keeping the public contact email and landing WhatsApp in history; other contact-like values and every image in `origin/main` are synthetic or demo ([details](SECRET_SCAN.md#owner-dispositions-and-artifact-review-2026-12-14)). **Release blocker:** `db-backup.yml` keeps encrypted production dumps as Actions artifacts, downloadable by anyone once the repository is public; backups must move elsewhere and the retained artifacts be deleted before the visibility change.
- **Evidence (2026-12-14, backups moved):** The backup workflow now runs in the private repository `tengolugar-backups` (first run green) and `db-backup.yml` was removed from this repository; see the [runbook](../production/OPERATIONS_RUNBOOK.md#database-backups-supabase-free). The 27 retained `db-backup-*` artifacts were saved by the owner offline and deleted here (0 artifacts left). Not reviewed: old backup run logs (they print dump size and row counts).

- **Owner dispositions (2026-12-22):** The `apps/nextjs/playwright.config.ts` candidates are test fixtures, as the [scan](SECRET_SCAN.md) recorded; gitleaks reports no leaks. The email-like matches in commit messages `8b05af64962d`, `2f81afb99cda` and `576220b00724` are all `support@github.com` (public). Every other PII-like row is in ignored, unpublished files (`.env`, `.playwright-mcp/`, `.cache/`, `.turbo/` logs). Nothing to rewrite or rotate.

<a id="ten-001"></a>

### TEN-001 — Verify tenant authorization at every private boundary

- **State / priority / effort:** DONE / P0 / L Owner sign-off 2026-12-14.
- **Relevant files:** `packages/api/src/trpc.ts`, `packages/api/src/auth/capabilities.ts`, `packages/api/src/modules/`, `packages/db/src/schema/`, `apps/nextjs/src/app/api/deposit-proof/`
- **Dependencies:** AUD-000, QA-001 integration prerequisites
- **Risk:** Missing scope can expose another tenant; adding shop features before authority is settled grows the blast radius.
- **Acceptance:** Two synthetic tenants prove rejection for reads/writes/IDs, proof downloads, role and removal scenarios where implemented; inventory public projections, admin exceptions, cron/caches and export paths; document RLS/connection role as verified separately, not presumed.
- **Validation:** pnpm test:integration; pnpm --filter @acme/nextjs test; pnpm test:e2e (isolated).
- **Evidence:** Static [tenant isolation inventory](TENANT_ISOLATION.md): 47 boundaries, 42 OK, 2 GAP, 3 NEEDS-DECISION; no cross-tenant read or write path found. Every private procedure takes `accountId`/`professionalId` from `professionalProcedure`, and every professional-owned repository query filters by both. Added `packages/api/src/__tests__/org-procedure.test.ts` (no org, insufficient and unknown role, signed out; 6 pass). Leftovers: [TEN-003](#ten-003), [TEN-004](#ten-004), [TEN-005](#ten-005); shop roles stay with [TEN-002](#ten-002). Integration and e2e suites were not run for this task.
- **Evidence (2026-12-13):** Acceptance met; ready for owner sign-off. `pnpm test:integration` ran green on real Postgres (28 files: db 4, api 24), and every owned repository with a client-supplied id carries a second-tenant case. The [inventory](TENANT_ISOLATION.md) now covers the copilot, usage-cap and trace boundaries added since 2026-12-03 (52 boundaries, 49 OK, 0 GAP, 1 DECIDED, 2 NEEDS-DECISION owned by TEN-002 and BOOK-003). `resolveCopilotAnswer` is scoped by account only, which is safe while shop roles are not wired; revisit with TEN-002. The e2e suite was not run for this update.
- **Sign-off (2026-12-14):** Owner approved the acceptance as recorded, including the two NEEDS-DECISION boundaries staying with TEN-002 and BOOK-003 and the account-only copilot scope until shop roles are wired.

<a id="sec-002"></a>

### SEC-002 — Close application security release gaps after focused review

- **State / priority / effort:** DEFERRED / P0 / L
- **Deferred by owner (2026-12-04):** Pause remediation. This does not waive the release gate. Resume with the verified Next.js 15.5.29 patch for the three known Next.js advisories; its PostCSS 8.4.31 pin is unchanged and needs separate disposition.
- **Relevant files:** `apps/nextjs/src/middleware.ts`, `apps/nextjs/src/app/api/`, `apps/nextjs/src/lib/security-headers.ts`, `packages/api/src/trpc.ts`, `pnpm-lock.yaml`
- **Dependencies:** AUD-000; coordinate SEC-003, TEN-001, BOOK-003, PAY-001 and MSG-001 rather than re-fixing them
- **Risk:** Report-only CSP does not enforce policy; unsafe tightening can break existing integrations. Advisory applicability and live controls unverified.
- **Acceptance:** Inventory middleware exceptions and auth/origin/upload/redirect/cron boundaries, scope applicability of current dependency advisories and confirm residual risk with synthetic negative checks; require explicit disposition for release blockers.
- **Validation:** pnpm --filter @acme/nextjs test; pnpm --filter @acme/api test; pnpm audit --prod (authorized network, review output before sharing).
- **Evidence (2026-12-03):** Middleware, CSP and public API controls inventoried in the [session log](sessions/2026-12-03-02.md#sec-002-public-api-review). No new access-control blocker found in the routes reviewed. The demo reset route's mocked authorization regression test [passed both cases](VALIDATION.md#follow-up-verification). The authorized npm audit found 11 advisories in five packages; see [first-pass triage](sessions/2026-12-03-02.md#production-advisory-triage). No dependency or live configuration changes were made.
- **Evidence (2026-12-13):** Remediation resumed in [release-security-gates](../../odd/tasks/release-security-gates.md). Next.js now resolves to `15.5.29`, the vendor minimum fix for the three moderate advisories; the lockfile changed only Next.js packages. Forced local gate (`TURBO_FORCE=true`: lint, typecheck, test, build) passed. PostCSS `8.4.31` remains, pinned exactly by Next.js `15.5.29` itself; it runs at build time over the project's own CSS, and no user input reaches it. Proposed disposition: accept it until a Next.js release lifts the pin, rather than overriding a framework pin (pending owner sign-off). Zod, `cross-spawn` and `minimatch` remain separate. Not yet done: report-only CSP and boundary dispositions (task T4).
- **Evidence (2026-12-13, CSP):** 90 days of Sentry CSP reports (10 issues) are dispositioned in the [operations runbook](../production/OPERATIONS_RUNBOOK.md#security-headers). The report-only policy now allows what Google Maps needs (`'wasm-unsafe-eval'`, `connect-src` `https://*.gstatic.com`, `data:`, `blob:`) and the photo fetch from `res.cloudinary.com`; Instagram's injected Facebook script and preview-only `vercel.live` stay blocked. Next step: about a week of clean reports in production, then enforce in a separate change. Middleware, upload, redirect and cron boundary dispositions remain.
- **Evidence (2026-12-14, boundaries):** Every S2 boundary has a disposition in the [session log](sessions/2026-12-14-01.md): middleware exceptions, tRPC origin and auth, cron, photo and receipt uploads, redirects, link previews and version are accepted with their source controls and tests. A new middleware test pins the full public list (mutation check: opening `/agenda` turns it red). The one remaining release blocker is enforcing the CSP after a week of clean reports.
- **Evidence (2026-12-22, CSP enforced):** 14 days of Sentry reports (105, 4 issues): the three Google Maps issues stopped on 2026-12-12 once their allowances were live; the only one still arriving is Instagram's injected Facebook script (TENGO-LUGAR-H), which stays blocked. `security-headers.ts` now sends the full policy as `Content-Security-Policy` with its Sentry `report-uri`, and no report-only copy; `security-headers.test.ts` pins it. Branch `fix/sec-002-enforce-csp`. Post-deploy checks are in the [runbook](../production/OPERATIONS_RUNBOOK.md#security-headers).
- **Sign-off (2026-12-14):** Owner accepted PostCSS `8.4.31` until a Next.js release lifts its exact pin; no override.

<a id="book-001"></a>

### BOOK-001 — Revalidate booking and deposit transitions under concurrency

- **State / priority / effort:** DONE / P0 / M Owner sign-off 2026-12-14.
- **Relevant files:** `packages/db/migrations/0001_booking_no_overlap.sql`, `packages/api/src/modules/{booking,availability,public-booking,schedule,deposit}/`
- **Dependencies:** AUD-000, QA-001 integration prerequisites
- **Risk:** Availability is advisory; DB exclusion does not independently define expiry, reschedule, hold or exception policy.
- **Acceptance:** Real Postgres proves one winner, adjacent slots, transaction-guarded reschedule/exception/expiry transitions, repeat requests and tenant/timezone cases. Retain half-open instant ranges and existing constraint; no schema rewrite without a demonstrated failure.
- **Validation:** pnpm test:integration; pnpm --filter @acme/api test.
- **Evidence (2026-12-03):** Six focused PostgreSQL suites initially passed (114 tests). Added four deterministic cases for receipt upload versus expiry and staff approval versus receipt replacement, covering both write orders. Both affected suites passed (20 tests total), API typecheck passed, and the scoped Gentle AI review approved without findings. The tests are in their own follow-up commit (`5e4b8ca`). See the [coverage audit](sessions/2026-12-03-03.md#mixed-operation-regressions). No application or migration changes.
- **Evidence (2026-12-13):** Acceptance met; ready for owner sign-off. Since 2026-12-03 the only new booking write path is the copilot, which reuses `booking.createAppointment` and adds historical (completed) saves that bypass the exclusion constraint by design. Added an integration case: five parallel identical historical saves store one visit; a mutation check (schedule lock removed) turns it red. Full `pnpm test:integration` green: 259 tests (db 40, api 219). No schema change.
- **Sign-off (2026-12-14):** Owner approved the acceptance as recorded.

<a id="qa-001"></a>

### QA-001 — Record a reproducible local and CI baseline

- **State / priority / effort:** IN_PROGRESS / P1 / M
- **Relevant files:** `docs/audit/VALIDATION.md`, `package.json`, `.github/workflows/ci.yml`, `docker-compose.dev.yml`, `docker-compose.test.yml`, `apps/nextjs/playwright.config.ts`
- **Dependencies:** Isolated DB/Clerk environment for browser E2E; no production targets
- **Risk:** Harness drops schemas and teardown removes volumes; low memory can produce an incomplete baseline; postinstall resolves Sherif.
- **Acceptance:** Run manifest-backed commands in small sequential batches; document exit codes and classify pre-existing failures versus environment limitations; no inferred pass.
- **Validation:** Execute approved rows in VALIDATION.md on the audited ref.
- **Evidence (2026-12-03):** The [PR #100 non-browser baseline](VALIDATION.md#qa-001-pr-100-and-current-main) covers the same Git tree as `main` at `7bf220e`. PR CI passed; local evidence records 1,767 unit tests across runs, 242 PostgreSQL integration tests, and a 3/3 build. No tests were rerun on the merge SHA. The owner deferred a fresh browser E2E run on 2026-12-04 due to local memory pressure. Existing local Playwright and owner manual preproduction checks are unchanged; see the [isolation checks](sessions/2026-12-03-05.md#next-step) before resuming.

<a id="db-003"></a>

### DB-003 — Reconcile the manual privacy procedure with now-stored data

- **State / priority / effort:** DONE / P1 / M — legal review approved by the owner's lawyer (owner statement, 2026-12-22); procedure reconciled at migration `0039` with a paper dry run (2026-12-14, `docs/policies/privacy-requests-procedure.md` §10). Owner decisions (2026-12-14): `trial_phone` kept on closure; the offline backup archive deleted. Legal review of deadlines and rights: approved (2026-12-22).
- **Relevant files:** `docs/policies/{privacy-requests-procedure,data-retention-policy-draft}.md`, `packages/db/src/schema/`, `packages/api/src/modules/{deposit,whatsapp-message}/`
- **Dependencies:** AUD-000, SEC-003; founder and qualified policy review before deletion/retention changes
- **Risk:** Missed copies and restores can leave data undisposed; indiscriminate deletion can destroy financial/operational records.
- **Acceptance:** Dry-run scoped access/correction/deletion/export across DB, private receipts, messaging metadata, demo data, providers and backups. Define who approves identity and actions; keep self-service and new retention enforcement deferred.
- **Validation:** git diff --check; walkthrough with synthetic case, and pnpm test:integration only if implementation later changes.

<a id="pay-001"></a>

### PAY-001 — Verify transfer receipt privacy, lifecycle and cleanup

- **State / priority / effort:** TODO / P1 / M
- **Relevant files:** `packages/api/src/modules/{deposit,public-booking}/`, `apps/nextjs/src/app/api/{deposit-proof,cron}/`, `packages/db/migrations/0025_deposit_proof_notice.sql`
- **Dependencies:** TEN-001 boundary coverage, BOOK-001 transitions, DB-003 policy for retention changes
- **Risk:** Upload does not prove payment; loss of private proof or remote object on failure complicates disputes.
- **Acceptance:** Verify owner/client authorization, limits, replace/retry and download isolation, deadline/late proof, approval/rejection, cleanup retry and remote deletion. Approve any retention change separately.
- **Validation:** pnpm test:integration; pnpm --filter @acme/nextjs test; pnpm test:e2e (deposit spec in isolated setup).

<a id="msg-001"></a>

### MSG-001 — Verify WhatsApp proof, delivery safeguards and spend

- **State / priority / effort:** TODO / P1 / M
- **Relevant files:** `packages/api/src/modules/{phone-verification,booking-reminder,deposit,whatsapp-message}/`, `apps/nextjs/src/app/api/cron/`, `docs/whatsapp-templates.md`
- **Dependencies:** SEC-003 hygiene, founder-provided provider dashboard evidence
- **Risk:** A local flag or recorded send is not consent or proof of delivery; retries and concurrency can double spend.
- **Acceptance:** Define whether disabling required verification also disables outbound codes; verify off/free behavior, consent, provider/template settings, proof expiry/replay/rate limits, claim and failure behavior, cancellation/deposit paths and aggregated spend alerts. No live send in baseline; no webhook assurance if no webhook exists.
- **Validation:** pnpm --filter @acme/api test; pnpm test:integration; pnpm --filter @acme/nextjs test.

<a id="met-001"></a>

### MET-001 — Separate estimated service revenue from money collected

- **State / priority / effort:** TODO / P1 / M
- **Relevant files:** `packages/api/src/modules/booking/{booking.service,booking.repository}.ts`, `apps/nextjs/src/app/agenda/_components/`, `docs/product/METRICS.md`
- **Dependencies:** AUD-000; founder confirms wording, handling of legacy unknown prices and reporting period
- **Risk:** Completed attendance is not proof of collection; combining proof/deposits and final receipts can double count.
- **Acceptance:** Keep day/week/month figures on every plan; distinguish expected, completed at booked price and actual cash only if independently captured. Use one status policy or distinguish the metrics across all views. Synthetic tests cover active/expired holds, historical rows, time boundaries, cancelled/no-show, partial/refund semantics and tenant scope.
- **Validation:** pnpm --filter @acme/api test; pnpm --filter @acme/nextjs test; pnpm test:integration.

<a id="prc-001"></a>

### PRC-001 — Align beta copy and access policy before measuring plan usage

- **State / priority / effort:** TODO / P1 / M
- **Relevant files:** `apps/nextjs/src/lib/site.ts`, `apps/nextjs/src/app/`, `packages/db/src/access-rules.ts`, `packages/api/src/trpc.ts`, `docs/product/PRICING.md`
- **Dependencies:** AUD-000; founder approves current promises, usage unit and policy before measuring; MET-002 for instrumentation
- **Risk:** Unexpected blocking or a contradicted promise loses users and bookings; measurements can carry personal data.
- **Acceptance:** Reconcile current offer vs hypotheses, measure intended consumption with no new tier gating/charging; define windows, statuses, grace, alerts, and handling of cancellation/rebooking/downgrade before proposing enforcement.
- **Validation:** pnpm --filter @acme/nextjs test; pnpm --filter @acme/api test; pnpm --filter @acme/db test.

<a id="ops-001"></a>

### OPS-001 — Verify incident signals and bounded high-traffic queries

- **State / priority / effort:** TODO / P1 / M
- **Relevant files:** `apps/nextjs/src/lib/sentry.ts`, `.github/workflows/`, `packages/api/src/modules/{clients,waitlist,booking-reminder}/`, `docs/production/OPERATIONS_RUNBOOK.md`
- **Dependencies:** QA-001, SEC-003; owner evidence for live alerts
- **Risk:** Adding tracing without scrubbing leaks data; unbounded lists/cron work can grow with users. No measured performance baseline.
- **Acceptance:** Record safe synthetic alert checks, worker errors/timeouts and useful budgets from representative local data; verify historical indexes vs actual plans and scope pagination where justified.
- **Validation:** pnpm test:integration; pnpm --filter @acme/nextjs test; authorized read-only plan inspection of synthetic data only.

<a id="ops-002"></a>

### OPS-002 — Verify current recovery and exact-revision deploy evidence

- **State / priority / effort:** TODO / P1 / M
- **Relevant files:** `docs/production/OPERATIONS_RUNBOOK.md`, `.github/workflows/{ci,deploy,db-backup}.yml`, `scripts/db-backup/`
- **Dependencies:** AUD-000; founder provides protected settings and fresh restore evidence
- **Risk:** Older restore receipt does not cover current migrations; a time-based deploy lookup need not identify the migrated revision.
- **Acceptance:** Document current isolated restore including storage references, observed RPO/RTO and ownership, settings protecting main, and proof matching commit, migration and deployment; no production restore/deploy in audit.
- **Validation:** git diff --check; review workflow linkage and isolated rehearsal; pnpm test:integration for local migration compatibility.

<a id="oss-001"></a>

### OSS-001 — Approve code and asset rights, license and release scope

- **State / priority / effort:** DONE / P0 / M (repository public since 2026-12-22)
- **Relevant files:** `package.json`, `docs/adr/`, `docs/audit/OPEN_SOURCE_READINESS.md`, `assets/fixtures and copied modules`
- **Dependencies:** Founder/qualified rights review and SEC-001 for release gate
- **Owner statement (2026-12-06):** the founder is the sole owner of Fulbbo; no contract was ever signed, and the former partners left the project. Fulbbo provenance is therefore not a legal blocker for relicensing. Remaining rights work: third-party code, assets, fonts and logos, and the T3 template MIT notice.
- **Risk:** Third-party code or branding rights may differ from code provenance; no current authority to publish.
- **Acceptance:** Clear inherited and third-party material, record license/scope approval, confirm all P0 gates and explicit visibility approval. Do not assume AGPL-3.0 selected.
- **Validation:** git ls-files -- 'LICENSE*' 'COPYING*' 'NOTICE*' 'SECURITY.md'; redacted rights inventory review.
- **Evidence (2026-12-14):** Owner chose AGPL-3.0-only ([ADR 0010](../adr/0010-managed-saas-open-source-model.md#decision-2026-12-14)). Added `LICENSE`, `NOTICE` (create-t3-turbo MIT, Plus Jakarta Sans OFL-1.1), `apps/nextjs/assets/fonts/OFL.txt`, the license field in every `package.json` and a README section that keeps the brand outside the license. Production dependency licenses reviewed locally; none vendored. Remaining for OSS-001: release scope and explicit visibility approval.

- **Release scope (2026-12-22, proposed):** Changing visibility publishes every ref, the full history, PRs, issues and retained Actions logs, not only `main`. Remote refs: `main`, no tags, and six branches. `feat/plans` (#121), `feat/copilot-pulse-once` (#125) and `docs/oss-002-reader-entry-points` (#127) are squash-merged, so their commits show as ahead of `main` but add nothing: delete them before the visibility change. The three `dependabot/*` branches back open PRs #71, #114 and #118 and can stay. Proposed scope: `main` with its full history as is (SEC-001 done). Remaining: owner approval of this scope and the explicit visibility change (Settings, Danger Zone), then enable private vulnerability reporting (OSS-002).

- **Evidence (2026-12-22, PR refs, comments and Actions logs):** GitHub keeps `refs/pull/*/head` after a branch is deleted and publishes them with the repository: a mirror clone reaches 668 commits against 363 in an ordinary clone. Gitleaks over all of them, with `.gitleaksignore`, finds 3 more matches, all placeholders: two Clerk test keys whose host decodes to `clerk.example.com` and the e2e `E2E_CRON_SECRET`; database URLs point at `localhost` or the fake `u:p` examples. The only real emails are the owner's public contact and its `+demo` alias, both already accepted. 128 PR and issue bodies and 118 comments (vercel, dependabot and GitGuardian bots, and the owner) hold no secret, phone or booking token; GitGuardian's alert on PR #4 resolved itself, and its commits hold only local test database URLs. 328 of the 329 Actions run logs: GitHub masked every secret; gitleaks only matches the CI's `clerk.example.com` placeholder; no phone or email. The 27 old backup runs log row counts (accounts, bookings), never row data. No artifacts remain.
- **Done (2026-12-22, owner):** Scope approved as proposed: the merged branches were deleted, the repository was made public with `main` and its full history, then renamed to `tengolugar` (the old URL redirects). Private vulnerability reporting is enabled (checked with the GitHub API).

<a id="oss-002"></a>

### OSS-002 — Prepare release-safe contributor docs and private reporting

- **State / priority / effort:** DONE / P1 / M
- **Relevant files:** `README.md`, `CONTRIBUTING.md`, `.env.example`, `.github/`, `proposed SECURITY.md`
- **Dependencies:** QA-001 for reproducibility; OSS-001 for release; SEC-001 for artifact clearance
- **Risk:** Example and demo artifacts may reveal PII or hidden setup assumptions; publishing is not implied.
- **Acceptance:** Fresh test-only setup; English/Spanish reader entry points, provider requirements and beta limitations, synthetic demo, contribution templates and confirmed private disclosure channel.
- **Evidence (2026-12-14):** Root [`SECURITY.md`](../../SECURITY.md) added: GitHub private vulnerability reporting (preferred) and the public contact email, response goals, scope and testing rules; linked from `CONTRIBUTING.md`. GitHub only offers private vulnerability reporting on public repositories: enable it in Settings → Code security right after the visibility change. Remaining: reader entry points and templates.
- **Evidence (2026-12-14, fresh setup):** A clean clone of `docs/security-policy` with `.env.example` copied as is: `pnpm install` (55 s), format, lint, typecheck, test pass; `build` failed on the blank `NEXT_PUBLIC_SENTRY_DSN`, fixed in `0af1de9` (blank = Sentry off, with a test), then passed. `pnpm db:test:up && pnpm test:integration`: 259 tests (db 40, api 219). `pnpm dev:local` served `/`, `/sign-in` and `/api/version` (200); `/agenda` redirects to the placeholder Clerk domain, as expected without keys. What works without provider accounts is documented in [CONTRIBUTING](../../CONTRIBUTING.md#fresh-setup-no-provider-accounts). Not run: e2e (needs Clerk test users) and a signed-in walkthrough.
- **Evidence (2026-12-22, reader entry points):** `README.md` opens with what the product is, beta status and limitations, a provider-accounts table and setup; `README.es.md` is the Spanish entry point. The internal handoff paragraph and the owner's personal demo email were removed from the README; "Pending on the project owner" became "Production deployment". Issue templates: `.github/ISSUE_TEMPLATE/` (bug report with a no-personal-data notice, feature request, and `config.yml` with blank issues off and a link to the security policy). The demo seed is synthetic (fictional `54911555001xx` phones, invented names). Remaining: enable private vulnerability reporting after the visibility change; update the security link in `config.yml` if the repository is renamed.
- **Done (2026-12-22):** Private vulnerability reporting enabled after the visibility change; the issue template's security link points at the renamed repository (#130).

<a id="ten-002"></a>

### TEN-002 — Validate staff permissions and ownership before a center slice

- **State / priority / effort:** BLOCKED / P1 / M
- **Relevant files:** `docs/product/MULTI_TENANT.md`, `docs/research/aesthetic-center-interview.md`, `odd/tasks/shops-rbac.md`, `packages/api/src/auth/capabilities.ts`
- **Dependencies:** Founder and field interviews; TEN-001 before expanding access
- **Risk:** Two membership authorities can diverge; premature roles/features broaden access.
- **Acceptance:** Approve role/tenant/booking ownership scenarios, revocation, former member links, visibility and any expand/contract plan. No memberships schema changes during audit.
- **Validation:** git diff --check; plan the later pnpm test:integration and role-based pnpm test:e2e scenarios.

<a id="ten-003"></a>

### TEN-003 — Decide database defense in depth for tenant isolation

- **State / priority / effort:** DONE / P2 / M Merged in PR #99 (`85e3d96`, 2026-12-03). Not verified: that migration `0034` was applied in production.
- **Decision (owner, 2026-12-03):** RLS stays enabled on every public table with no policies (it shields the Supabase Data API roles `anon`/`authenticated`); the app connects with a role that bypasses RLS, so tenant isolation remains application-layer scoping plus the mutation-checked repository tests. Do not invent per-tenant policies. Verified read-only on `turno-barberia` (2026-12-03): 21/21 public tables have RLS enabled and 0 policies; `postgres` has `bypassrls`. The role inside the app's `POSTGRES_URL` is still not verified.
- **Done:** migration `0034_rls_all_tables` (generated by Drizzle from `.enableRLS()` on all 21 tables, not applied to any remote database) and `packages/db/src/__tests__/integration/rls.integration.test.ts`, which fails when a public table lacks RLS (mutation-checked). Any future table must be added to a new migration.
- **Accepted risk (owner, 2026-12-03, adversarial review):** applying `0034` takes an `ACCESS EXCLUSIVE` lock per table even though RLS is already on in production, in the reverse order of the profile/deposit saves, so an overlapping save can deadlock with the deploy. It fails safe (`lock_timeout` 5s, one transaction, deploy re-run); merge at a quiet hour. Not verified: that the `SUPABASE_MIGRATIONS_URL` role owns the tables (it created them).
- **Relevant files:** `packages/db/src/client.ts`, `packages/db/migrations/`, `.github/workflows/deploy.yml`
- **Dependencies:** TEN-001 inventory; owner access to the Supabase role settings
- **Risk:** Isolation rests only on application filters; one missing `accountId` condition, or a leaked connection string with a privileged role, exposes every tenant. RLS with a pooled single role can also add cost without protection.
- **Acceptance:** Record the production runtime role and its privileges (not presumed), then decide: keep app-layer scoping plus the mutation-checked repository tests, add a least-privilege runtime role separate from migrations, or adopt RLS. No migration without that decision.
- **Validation:** git diff --check; later pnpm test:integration if a role or policy change is approved.

<a id="ten-004"></a>

### TEN-004 — Pin that shop accounts never resolve as individual professionals

- **State / priority / effort:** DONE / P2 / S Merged in PR #99 (`85e3d96`, 2026-12-03).
- **Done (2026-12-03):** integration case added to `account.repository.integration.test.ts`; mutation-checked (removing the `kind` condition turns it red).
- **Relevant files:** `packages/api/src/modules/account/account.repository.ts`, `packages/api/src/modules/account/__tests__/account.repository.integration.test.ts`
- **Dependencies:** QA-001 integration prerequisites
- **Risk:** `findContextByClerkUserId` (lines 50–64) filters `kind = individual`; no test fails if that filter is dropped, and a shop owner or member would then get a professional context without any role check.
- **Acceptance:** Integration case: a `shop` account owned by the caller with a professional linked to the caller resolves `null`; mutation-check by removing the `kind` condition.
- **Validation:** pnpm test:integration.

<a id="ten-005"></a>

### TEN-005 — Harden low-severity ownership edges (photo ids, demo reset, onboarding draft)

- **State / priority / effort:** DONE / P3 / S Merged in PR #99 (`85e3d96`, 2026-12-03); the onboarding draft stays deferred.
- **Done (2026-12-03):** `isUnderPrefix` (`lib/photo-upload.ts`) rejects `..` segments in photo ids (account and gallery services, unit tests); `resetDemo` now refuses when the demo user owns a barber whose slug is not the demo slug (integration test, RED then GREEN).
- **Deferred by owner (2026-12-03):** Keep the anonymous `/empezar` draft flow unchanged. A leftover draft can be reused on a shared browser profile; revisit if that scenario becomes common. The deferral applies only to the draft, not to the photo and demo changes under review.
- **Accepted risk (owner, 2026-12-03, adversarial review):** the `resetDemo` guard proves the owner holds only the `demo` slug, not that the account is a seeded demo; a real account that claimed `demo` before it was reserved (`9ccaa82`) and was then set as `DEMO_CLERK_USER_ID` would be replaced. Production checked read-only: the only `demo` professional is the seeded individual account (created 2026-12-03 07:00 UTC), so it does not apply today. A demo marker column was rejected as speculative.
- **Relevant files:** `packages/api/src/modules/account/account.service.ts`, `packages/api/src/modules/gallery/gallery.service.ts`, `packages/api/src/modules/demo/demo.repository.ts`, `apps/nextjs/src/lib/onboarding-draft.ts`
- **Dependencies:** none; Cloudinary path behavior to confirm in a test environment
- **Risk:** Photo ownership is a `startsWith` prefix check that accepts `..` segments (whether Cloudinary treats them literally is not verified). `resetDemo` deletes every account owned by `DEMO_CLERK_USER_ID`, so a mis-set variable pointing at a real user deletes that account. The onboarding draft key is not per Clerk user, so a shared browser can show one user's draft to another.
- **Acceptance:** Reject public ids with `..` or empty segments (unit test); decide whether `resetDemo` must also require the `demo` slug before deleting. Each implemented change ships with its test; draft isolation is outside the current scope.
- **Validation:** pnpm --filter @acme/api test; pnpm --filter @acme/nextjs test.

<a id="book-002"></a>

### BOOK-002 — Preserve historical visits when policy changes

- **State / priority / effort:** TODO / P2 / S
- **Relevant files:** `packages/api/src/modules/booking/`, `apps/nextjs/e2e/agenda-history.spec.ts`, `odd/tasks/attendance.md`
- **Dependencies:** BOOK-001, MET-001, PRC-001 for changing definitions
- **Risk:** Treating past visits like future holds can break history, revenue or message behavior.
- **Acceptance:** Confirm existing completed-history, non-blocking overlap and manual duration behavior; no reminders for past visits, and no hidden quota change.
- **Validation:** pnpm --filter @acme/api test; pnpm test:e2e (history spec in isolated setup).

<a id="book-003"></a>

### BOOK-003 — Review public booking and manage-link safety/UX

- **State / priority / effort:** TODO / P1 / M
- **Relevant files:** `apps/nextjs/src/app/[slug]/`, `apps/nextjs/src/app/reserva/`, `packages/api/src/modules/{public-booking,rate-limit,waitlist}/`
- **Dependencies:** TEN-001 and SEC-002 coordination; SEC-003 owns telemetry redaction
- **Risk:** Rate limits must not disclose customer existence or penalize normal shared networks; avoid increasing bearer-link visibility.
- **Acceptance:** Synthetic mobile/keyboard flows cover booking, verification, waitlist, cancellation/rebooking, accessible errors and minimum public data; document rate-limit trust assumptions.
- **Validation:** pnpm --filter @acme/nextjs test; pnpm --filter @acme/api test; pnpm test:e2e (isolated).

<a id="met-002"></a>

### MET-002 — Define low-data activation, retention and unit economics

- **State / priority / effort:** TODO / P2 / M
- **Relevant files:** `docs/product/{METRICS,LAUNCH}.md`, `packages/api/src/modules/whatsapp-message/`
- **Dependencies:** SEC-003, DB-003, founder sign-off before instrumentation
- **Risk:** Small cohorts can be reidentified; provider prices and limits vary.
- **Acceptance:** Define denominators, period, actor and aggregation; use current anonymized counts and actual costs only when authorized; no raw exports.
- **Validation:** git diff --check; synthetic metric definition walkthrough.

<a id="arc-000"></a>
<a id="arc-001"></a>
<a id="arc-002"></a>

### ARC-000 / ARC-001 / ARC-002 — Use existing slices, build provider seams only for proven needs

- **State / priority / effort:** DEFERRED / P2 / M
- **Relevant files:** `docs/architecture/TARGET.md`, `docs/adr/`, `packages/api/src/{modules,auth}/`
- **Dependencies:** TEN-001, TEN-002 or specific testability/safety case
- **Risk:** Wider interfaces, PK churn or duplicate identities add risk and coupling.
- **Acceptance:** If needed, localize an actual change to a slice; prove boundary, regression coverage and no new cycles; preserve existing providers and Account identity.
- **Validation:** git diff --check; pnpm --filter @acme/api test; pnpm test:integration for persistence changes.

<a id="arc-004"></a>

### ARC-004 — Audit local Compose with Clerk development only

- **State / priority / effort:** IN_PROGRESS / P1 / M (audit only)
- **Acceptance:** From a fresh checkout, launch interactive development through Compose in under 10 minutes with only Clerk development as an external account. Use deterministic local PostgreSQL fixtures for two organizations and three professionals; prove tenant isolation with no Clerk keys, account or calls in CI/evals. Keep production behavior and providers unchanged. Stop and re-scope if the work would exceed about three workdays.
- **Evidence (2026-12-04):** [Provider inventory and audit handoff](sessions/2026-12-04-01.md) separate existing support from required proof. Compose currently starts only PostgreSQL. The schema supports multiple professionals per shop, but the private shop resolver and UI are not wired. Confirm the required signed-in flow before implementing.
- **Out of scope:** Production provider replacement, application auth bypasses, generic adapters, and shop product features not separately authorized.

<a id="prc-002"></a>
<a id="pay-002"></a>

### PRC-002 / PAY-002 — Separate SaaS billing from any future payment integration

- **State / priority / effort:** DEFERRED / P2 / L
- **Relevant files:** `docs/product/PRICING.md`, `packages/api/src/modules/deposit/`, `future approved payment slice`
- **Dependencies:** Validated demand, approved terms and founder decision, PRC-001 and PAY-001
- **Risk:** Provider fees, account binding, idempotency and refunds are unresolved; no redirect-based confirmation.
- **Acceptance:** Separate subscription from deposits; before any scoped implementation approve ownership and verify signed events, amount/currency/reference/recipient and duplicate/out-of-order reconciliation against provider sandbox.
- **Validation:** git diff --check now; later test contract, pnpm test:integration and sandbox only after approval.

<a id="arc-003"></a>
<a id="msg-002"></a>
<a id="oss-003"></a>

### ARC-003 / MSG-002 / OSS-003 — Defer portability, automation and sponsorship bets

- **State / priority / effort:** DEFERRED / P3 / M
- **Relevant files:** `docs/architecture/TARGET.md`, `docs/product/LAUNCH.md`, `docs/audit/OPEN_SOURCE_READINESS.md`
- **Dependencies:** Measured demand/cost; OSS-001 before public activity
- **Risk:** Complexity and vendor changes can consume capacity; neither credits nor sponsorship are guaranteed.
- **Acceptance:** Only scope when adoption or measured costs warrant it; preserve deterministic critical flows and honest provider requirements.
- **Validation:** git diff --check; compare against approved scope and measurable need.

### LATAM-001 — Prepare for Latin America only when a first non-Argentine user exists

- **State / priority / effort:** DEFERRED / P3 / M
- **Evidence:** `Account.timezone` already exists per account (`packages/db/src/schema/account.ts:39`, default `America/Argentina/Buenos_Aires`) and is validated as IANA (`packages/db/src/schemas.ts:96`), but onboarding never asks for it (`OnboardInput` in `packages/api/src/modules/account/account.repository.ts:13` has no timezone). Argentina-specific code: `ARGENTINA_PROVINCES` and `normalizeArgentineWhatsapp` in `packages/db/src/onboarding-rules.ts` / `schemas.ts`, `locality-fields.tsx`, `booking-flow.tsx`; es-AR copy; ARS pricing.
- **Relevant files:** the files above plus `docs/product/PRICING.md`
- **Dependencies:** a real prospect outside Argentina; MSG-001 (WhatsApp templates and costs by country), PAY-002 (Mercado Pago coverage per country), DB-003 (privacy law per country)
- **Risk:** A country selector alone is cosmetic: provinces, phone normalization, currency, copy, WhatsApp pricing and payments would still assume Argentina.
- **Acceptance:** Decide per target country: timezone source (country list or device), region list, phone format, currency and tax, templates, payments, legal. Keep the Argentine path unchanged.
- **Validation:** none now; define when scoped. Do not add a country field to onboarding before then.

## Historical crosswalk

- Legacy **BACKUP-001**, **CI-001** → OPS-002: retain the dated successful rehearsal and workflow changes; obtain fresh exact-ref evidence. Legacy **OBS-001/002/003** → SEC-003 and OPS-001; **OBS-004** → MET-002, deferred until privacy approval.
- Legacy **SEC-001/019**, **MSG-001/002/003** → MSG-001: do not confuse previously recorded code or provider decisions with this audit's secret scan or current operating state. Legacy **SEC-002/003/004/007/008/009/018** → SEC-002, BOOK-003 and PAY-001. Advisory versions in the earlier record are not this ref's lockfile.
- Legacy **BOOK-001/003/004** → BOOK-001 (existing retry recovery, exception lock and live-hold filters are evidence, not missing features); legacy **BOOK-002** → BOOK-002 (preserve shipped behavior).
- Legacy **PRIV-001** and **DB-003** → DB-003 (manual procedure needs reconciliation; retain deferral of automated erasure). Legacy **DB-001/002** → OPS-001; **DB-004** → OPS-002. Legacy **CI-002/003/004** → QA-001; preserve earlier E2E CI deferral unless reconsidered. Legacy **SEO-001/002** remain historical completions; no new task without evidence.
- `odd/tasks/shops-rbac.md`, `odd/tasks/deposit*.md` and WhatsApp feature records remain specifications and delivery evidence under TEN-002, PAY-001 and MSG-001, not duplicate current audit status.
