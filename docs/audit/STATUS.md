# Phase 0 status — non-browser baseline recorded

**Updated:** 2026-12-04 · **QA baseline:** `main` at `7bf220e` (same Git tree as PR #100 head) · **Active implementation:** none.

The original static audit covered individual onboarding, booking and agenda, manual deposit receipts, and notification paths at `4d216eb`. See [inventory](INVENTORY.md), [findings](FINDINGS.md) and the [initial session log](sessions/2026-12-03-01.md). Local and CI checks do not establish deployment settings, live behavior or commercial claims.

- **Now:** [ARC-004](BACKLOG.md#arc-004) audits a local Compose flow with Clerk development as the only external account and separate Clerk-free CI/evals. The [handoff](sessions/2026-12-04-01.md) records the fixtures, provider boundaries and pending decision on the signed-in flow.
- **SEC-002:** The owner deferred remediation; the release gate remains unresolved. [The backlog](BACKLOG.md#sec-002) records the Next.js patch target and separate PostCSS follow-up. No dependencies changed.
- **BOOK-001:** The [four mixed-operation cases](sessions/2026-12-03-03.md#mixed-operation-regressions) passed, the scoped review found no issues, and PR #100 merged the tests at `7bf220e`.
- **QA-001:** [The PR #100 CI and local baseline](VALIDATION.md#qa-001-pr-100-and-current-main) covers the same code as `main` at `7bf220e`; neither was a separate run on the merge commit. The owner deferred a fresh full Playwright run due to memory pressure. Existing local Playwright and manual preproduction checks are unchanged; [verify isolation](sessions/2026-12-03-05.md#next-step) when resuming.
- **TEN-005 decision:** The owner deferred changes to the anonymous onboarding draft; the photo and demo changes merged in PR #99.
- **TEN-001 evidence:** [Tenant isolation inventory](TENANT_ISOLATION.md) is in REVIEW on `audit/ten-001`: 47 boundaries, 42 OK, 2 GAP, 3 NEEDS-DECISION, no cross-tenant path found. Added `org-procedure.test.ts` (6 pass). Follow-ups TEN-003, TEN-004 and TEN-005 merged in PR #99 (`85e3d96`) and are DONE; TEN-001 stays REVIEW until the two-tenant integration matrix runs. Integration/e2e not run for this task.
- **SEC-003 evidence:** Synthetic tests and source changes now cover token placeholders, phone/email scrubbing, retained breadcrumbs, and exception-safe notification-failure logs. Tests and runtime validation remain pending with Claude.
- **SEC-001 evidence:** [Local secret scan](SECRET_SCAN.md) is in REVIEW on `fix/sec-003-telemetry-scrub` at `c1c3b3d58142`. No Git credential was confirmed; local ignored credential material did not match other scanned text. The owner still needs to disposition the historical Playwright candidate and possible personal data, and clear assets and external artifacts before publication.
- **Release blockers:** The [publication checklist](OPEN_SOURCE_READINESS.md) is not cleared. No clean-history attestation, full tenant/security coverage, current recovery proof, license/scope approval or visibility authorization.
- **Decisions pending:** Founder confirms tier/copy/usage policy, retention and receipt disposition, shop permission authority, license and release scope. Provider changes, billing, production migrations and rollout are not authorized.

[BACKLOG.md](BACKLOG.md) owns individual task states. The [roadmap](ROADMAP.md) explains sequencing, not approvals.
