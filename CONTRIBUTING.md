# Contributing

## Workflow

1. Branch from `main` (`feat/...`, `fix/...`, `docs/...`).
2. For anything beyond a small fix, create `odd/tasks/<feature-name>.md` (objective, scope, task checklist, evidence) and keep it updated.
3. Work test-first: write the test, see it fail, implement, refactor.
4. Make small work-unit commits with Conventional Commit messages (`feat(api): ...`). Tests and docs travel with the behavior they cover.
5. Run the local gate: `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
6. Open a PR using the template and fill in every section.

Found a vulnerability? Do not open an issue or PR: follow [SECURITY.md](SECURITY.md).

## The documented + tested rule

A PR that changes production source (`apps/*/src/**`, `packages/*/src/**`) must also change at least one test file AND at least one documentation file. The `pr-guard` CI job fails the PR otherwise. "Documentation" is `docs/**`, any `CLAUDE.md`, any `README.md` or `odd/**`: update the `CLAUDE.md` of the package you touched when its structure or conventions change.

## Code rules

See root `CLAUDE.md`: vertical slice + service layer, DI, `accountId` on every table and query, capabilities via `orgProcedure` (shop accounts), English code and docs, Spanish UI copy and `TRPCError` messages, no `as any` in production code.

Fulbbo code may be reused by copy, adapted to this repository and tested here; never depend on `../fulbito` and never bring its branding or copy ([ADR 0005](docs/adr/0005-reuse-fulbbo-code.md)).

## Decisions

Expensive-to-reverse decisions get an ADR in `docs/adr/` (next number, context, decision, consequences).
