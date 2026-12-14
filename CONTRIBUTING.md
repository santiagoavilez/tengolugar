# Contributing

## Workflow

1. Branch from `main` (`feat/...`, `fix/...`, `docs/...`).
2. For anything beyond a small fix, create `odd/tasks/<feature-name>.md` (objective, scope, task checklist, evidence) and keep it updated.
3. Work test-first: write the test, see it fail, implement, refactor.
4. Make small work-unit commits with Conventional Commit messages (`feat(api): ...`). Tests and docs travel with the behavior they cover.
5. Run the local gate: `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build`.
6. Open a PR using the template and fill in every section.

## Fresh setup (no provider accounts)

Needs Node >= 22.14, pnpm 10.6.3 and Docker. Checked from a clean clone on 2026-12-14:

```bash
pnpm install
cp .env.example .env          # placeholders are enough for everything below
pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build
pnpm db:test:up && pnpm test:integration   # throwaway Postgres on port 5433
pnpm dev:local                # dev Postgres on 5434, migrations, Next on :3000
```

| Works with the placeholders                                                                                          | Needs your own account (free tiers are enough)                                                                                 |
| -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| The local gate, unit and integration tests (real Postgres in Docker)                                                 | Signing in and the whole `/agenda` panel: Clerk **development** keys (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`) |
| The landing, `/sign-in` page shell, legal pages and public booking pages of businesses in your dev database          | Profile and gallery photos, deposit receipts: Cloudinary (README, "Cloudinary setup")                                          |
| WhatsApp codes: off by default; with the flag on and no Meta credentials, codes print to the server console          | Real WhatsApp messages: a Meta WhatsApp Business number (README)                                                               |
| Sentry, maps, push and the agenda copilot stay off while their variables are unset (commented out in `.env.example`) | Each one's own keys (README sections)                                                                                          |

`/demo` and `/probar` need a Clerk demo user and a seed (README, "Live demo"). Never point a local run at production: `dev:local` forces the local `POSTGRES_URL`.

`pnpm install` warns that the build script of `@clerk/shared` was ignored; the gate, the tests and `dev:local` pass without it.

Found a vulnerability? Do not open an issue or PR: follow [SECURITY.md](SECURITY.md).

## The documented + tested rule

A PR that changes production source (`apps/*/src/**`, `packages/*/src/**`) must also change at least one test file AND at least one documentation file. The `pr-guard` CI job fails the PR otherwise. "Documentation" is `docs/**`, any `CLAUDE.md`, any `README.md` or `odd/**`: update the `CLAUDE.md` of the package you touched when its structure or conventions change.

## Code rules

See root `CLAUDE.md`: vertical slice + service layer, DI, `accountId` on every table and query, capabilities via `orgProcedure` (shop accounts), English code and docs, Spanish UI copy and `TRPCError` messages, no `as any` in production code.

Fulbbo code may be reused by copy, adapted to this repository and tested here; never depend on `../fulbito` and never bring its branding or copy ([ADR 0005](docs/adr/0005-reuse-fulbbo-code.md)).

## Decisions

Expensive-to-reverse decisions get an ADR in `docs/adr/` (next number, context, decision, consequences).
