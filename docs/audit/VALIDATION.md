# Validation baseline — not run

Phase 0 used static inspection only. Run the baseline on the audited ref (or record the replacement ref), with synthetic fixtures and a disposable local/test environment. Claude owns execution and records the date, ref, platform, exit code and redacted failures here. A skipped check is not a pass.

| Check | Command from the repository root | Source / prerequisite | Result |
| --- | --- | --- | --- |
| Reproducible dependencies | `pnpm install --frozen-lockfile` | Root `package.json` pins pnpm 10.6.3 and requires Node >=22.14; postinstall runs `lint:ws`, whose Sherif invocation is not pinned | NOT RUN (node_modules left untouched) |
| Formatting check | `pnpm format` | Root Turbo script; no auto-fix for baseline | PASS 2026-12-03 (8/8 tasks) |
| Lint | `pnpm lint` | Root Turbo script | PASS 2026-12-03, 3 warnings (1 each in db, api, nextjs). One earlier `--force` run failed in 6 packages (exit 2, cause not isolated); plain rerun and per-package run pass |
| Workspace lint | `pnpm lint:ws` | Root Sherif script; tool availability/network may matter | NOT RUN |
| Typecheck | `pnpm typecheck` | Root Turbo script | PASS 2026-12-03 (10/10, forced) |
| Unit tests | `pnpm test` | Turbo delegates to Vitest in Next/API/DB | PASS 2026-12-03: nextjs 863, api 705, db 180, pr-guard 9 tests |
| Time-shifted unit tests | `pnpm test` with `TZ=UTC` and `TEST_SHIFT_DAYS=365` in the environment | CI sets the shift; repeat at +1 day for date changes per CLAUDE.md | PASS 2026-12-03 (TEST_SHIFT_DAYS=365, TZ=UTC; same counts); +1 day not run |
| Test DB startup | `pnpm db:test:up` | `docker-compose.test.yml`; Postgres 17, dedicated test endpoint | PASS 2026-12-03 (container healthy) |
| PostgreSQL integration | `pnpm test:integration` | API and DB Vitest integration configs, sequential; review `TEST_DATABASE_URL` before running | PASS 2026-12-03: 39 + 196 tests |
| Browser E2E | `pnpm test:e2e` | Root starts test DB and calls the Next workspace Playwright script; dedicated app port, Chromium and isolated Clerk test configuration per [E2E README](../../apps/nextjs/e2e/README.md) | NOT RUN (needs Clerk test config) |
| Test DB teardown | `pnpm db:test:down` | Compose `down -v` **removes test volumes**; verify the disposable project first | NOT RUN (test DB left up) |
| Build | `pnpm build` | Turbo invokes Next and TypeScript; use local/test-only env, following the CI build configuration | PASS 2026-12-03 (3/3 tasks) |
| Local dev & migrations | `pnpm dev:local` | `scripts/dev-local.mjs` starts dev Compose on a different port, runs the DB migration script, starts Next; stop the server and use `pnpm db:dev:down` after the check | NOT RUN |
| Migration only | `pnpm db:migrate` | Optional isolated check; root forwards to the DB workspace runner, which can load root dotenv. Explicitly verify a disposable local `POSTGRES_URL` before executing | NOT RUN |
| Source PR policy | `pnpm --filter @acme/pr-guard check <base-branch>` | PR guard checks docs/tests on a source change; choose actual base | NOT RUN |

Inspect [root scripts](../../package.json), workspace scripts ([API](../../packages/api/package.json), [DB](../../packages/db/package.json), [web](../../apps/nextjs/package.json), [UI](../../packages/ui/package.json)), and [CI](../../.github/workflows/ci.yml). `db:generate` writes migration files and is not a baseline command. The integration harness drops schemas and checks only the host allowlist; a local hostname, tunnel or proxy is not by itself proof that the database is disposable. No DB, provider, Docker, install, server, lint, typecheck, test or build command was executed in Phase 0.

## Follow-up verification

[SEC-001 redacted evidence and exact scan options](SECRET_SCAN.md): local inventory and 295 reachable commits inspected; no Git credential confirmed. This is not provider validation, binary content clearance or retained-artifact clearance. No baseline commands were rerun.

Use focused existing tests where available (`pnpm --filter @acme/api exec vitest run <test-path>` or `pnpm --filter @acme/nextjs exec vitest run <test-path>`). Establish test targets in the [backlog](BACKLOG.md); neither a static search nor the historical [runbook](../production/OPERATIONS_RUNBOOK.md) is a baseline result. For credential checks record only scope, counts, classification and redacted references; do not store raw output.
