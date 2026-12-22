# scripts/pr-guard

CI guard that enforces the repository rule: a PR that changes production source must also change a test AND a documentation file.

## Structure

```
src/evaluate-pr-changes.ts       # pure: evaluatePrChanges(changedFiles) -> { ok, missing: ("test"|"doc")[] }
src/evaluate-pr-changes.test.ts  # unit tests (docs-only, src+test+doc, missing test, missing doc, test-only, tooling-only...)
src/cli.ts                       # git diff --name-only origin/<base>...HEAD, prints a clear failure message
```

## The rule

- Source = any non-test file under `apps/*/src/**` or `packages/*/src/**`.
- Test = `**/*.test.ts(x)`, anything under `__tests__/`, anything under `e2e/`.
- Doc = `docs/**`, `odd/**`, any `CLAUDE.md`, any `README.md`.
- No source change -> pass. Source change -> needs at least one test AND one doc.

## Commands

```bash
pnpm --filter @acme/pr-guard test
pnpm --filter @acme/pr-guard check main   # run against a local base branch (needs origin/main)
```

CI runs it as a step of the `quality` job (pull requests only, `fetch-depth: 0`); the required `ci` check fails when it does.

## Conventions

- Keep `evaluatePrChanges` pure and free of I/O; all git access stays in `cli.ts`.
- Change the rule only together with root `CLAUDE.md`, `CONTRIBUTING.md` and the PR template, and update the unit tests first (TDD).
- Paths are normalized to `/` so the guard behaves the same on Windows.

## Do NOT

- Add escape hatches (labels, `[skip guard]` in titles). If a PR truly needs an exception, change the rule through a PR.
- Make the guard depend on file contents; it only looks at paths.
