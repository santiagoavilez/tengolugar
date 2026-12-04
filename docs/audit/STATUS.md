# Phase 0 status — static audit ready for review

**Updated:** 2026-12-03 · **Snapshot:** `feat/whatsapp-cancellation-notice` at `4d216eb` · **Active implementation:** none.

The branch implements individual onboarding, booking and agenda, manual deposit receipts, and notification paths. This audit did not verify deployment settings, live data, commercial claims or runtime behavior. See [inventory](INVENTORY.md), [findings](FINDINGS.md) and the [session log](sessions/2026-12-03-01.md).

- **Now:** [SEC-002](BACKLOG.md#sec-002) is in progress. The [static route review](sessions/2026-12-03-02.md#sec-002-public-api-review) found no new access-control blocker. Both mocked demo reset authorization cases passed. The authorized npm audit reported 11 advisories; [first-pass triage](sessions/2026-12-03-02.md#production-advisory-triage) recommends a focused Next.js patch first. Outstanding SEC-003 verification and the AUD-000 baseline remain separate.
- **BOOK-001:** The [four mixed-operation cases](sessions/2026-12-03-03.md#mixed-operation-regressions) passed, the scoped review found no issues, and the tests are in a separate follow-up commit (`5e4b8ca`).
- **QA-001:** [Baseline audit in progress](sessions/2026-12-03-04.md). PR #99 CI is verified; its head tree matches current main at `85e3d96`. Next: record a broad local baseline on a clean checkout and keep E2E separate until its isolated prerequisites are verified.
- **TEN-005 decision:** The owner deferred changes to the anonymous onboarding draft; the photo and demo changes remain in review.
- **TEN-001 evidence:** [Tenant isolation inventory](TENANT_ISOLATION.md) is in REVIEW on `audit/ten-001`: 47 boundaries, 42 OK, 2 GAP, 3 NEEDS-DECISION, no cross-tenant path found. Added `org-procedure.test.ts` (6 pass). Follow-ups TEN-003 (DB backstop decision), TEN-004 (shop resolver test), TEN-005 (low edges). Integration/e2e not run for this task.
- **SEC-003 evidence:** Synthetic tests and source changes now cover token placeholders, phone/email scrubbing, retained breadcrumbs, and exception-safe notification-failure logs. Tests and runtime validation remain pending with Claude.
- **SEC-001 evidence:** [Local secret scan](SECRET_SCAN.md) is in REVIEW on `fix/sec-003-telemetry-scrub` at `c1c3b3d58142`. No Git credential was confirmed; local ignored credential material did not match other scanned text. The owner still needs to disposition the historical Playwright candidate and possible personal data, and clear assets and external artifacts before publication.
- **Release blockers:** The [publication checklist](OPEN_SOURCE_READINESS.md) is not cleared. No clean-history attestation, full tenant/security coverage, current recovery proof, license/scope approval or visibility authorization.
- **Decisions pending:** Founder confirms tier/copy/usage policy, retention and receipt disposition, shop permission authority, license and release scope. Provider changes, billing, production migrations and rollout are not authorized.

[BACKLOG.md](BACKLOG.md) owns individual task states. The [roadmap](ROADMAP.md) explains sequencing, not approvals.
