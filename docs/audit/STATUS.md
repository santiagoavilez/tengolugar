# Phase 0 status — non-browser baseline recorded

**Updated:** 2026-12-14 · **Baseline:** `main` at `df06c77` (PR #116, deployed) · **Active implementation:** [release-security-gates](../../odd/tasks/release-security-gates.md) on `chore/sec-002-boundary-dispositions`.

The original static audit covered individual onboarding, booking and agenda, manual deposit receipts, and notification paths at `4d216eb`. See [inventory](INVENTORY.md), [findings](FINDINGS.md) and the [initial session log](sessions/2026-12-03-01.md). Local and CI checks do not establish deployment settings, live behavior or commercial claims.

- **Now:** [ARC-004](BACKLOG.md#arc-004) audits a local Compose flow with Clerk development as the only external account and separate Clerk-free CI/evals. The [handoff](sessions/2026-12-04-01.md) records the fixtures, provider boundaries and pending decision on the signed-in flow.
- **SEC-002:** Next.js 15.5.29 merged in PR #116; PostCSS `8.4.31` accepted by the owner until Next.js lifts its pin. Every boundary has a [disposition](sessions/2026-12-14-01.md). One release blocker remains: enforce the report-only CSP after about a week of clean production reports (from 2026-12-14).
- **BOOK-001:** DONE with owner sign-off (2026-12-14); see [the backlog](BACKLOG.md#book-001).
- **QA-001:** [The PR #100 CI and local baseline](VALIDATION.md#qa-001-pr-100-and-current-main) covers the same code as `main` at `7bf220e`; neither was a separate run on the merge commit. The owner deferred a fresh full Playwright run due to memory pressure. Existing local Playwright and manual preproduction checks are unchanged; [verify isolation](sessions/2026-12-03-05.md#next-step) when resuming.
- **TEN-005 decision:** The owner deferred changes to the anonymous onboarding draft; the photo and demo changes merged in PR #99.
- **DB-003:** IN REVIEW. The privacy procedure now covers deposit receipts, WhatsApp send records, copilot traces, signup and trial phones and the backup archive; one owner decision remains: how long to keep the offline backup archive (procedure §7).
- **TEN-001:** DONE with owner sign-off (2026-12-14): 52 boundaries, 0 GAP, two NEEDS-DECISION owned by TEN-002 and BOOK-003; see [the inventory](TENANT_ISOLATION.md).
- **SEC-003 evidence:** Synthetic tests and source changes now cover token placeholders, phone/email scrubbing, retained breadcrumbs, and exception-safe notification-failure logs. Tests and runtime validation remain pending with Claude.
- **SEC-001 evidence:** [Local secret scan](SECRET_SCAN.md) is in REVIEW on `fix/sec-003-telemetry-scrub` at `c1c3b3d58142`. No Git credential was confirmed; local ignored credential material did not match other scanned text. The owner still needs to disposition the historical Playwright candidate and possible personal data, and clear assets and external artifacts before publication.
- **Release blockers:** The [publication checklist](OPEN_SOURCE_READINESS.md) is not cleared: CSP enforcement, release scope approval, enabling GitHub private vulnerability reporting, contributor setup, privacy reconciliation and visibility authorization.
- **Decisions pending:** Founder confirms tier/copy/usage policy, retention and receipt disposition, shop permission authority, license and release scope. Provider changes, billing, production migrations and rollout are not authorized.

[BACKLOG.md](BACKLOG.md) owns individual task states. The [roadmap](ROADMAP.md) explains sequencing, not approvals.
