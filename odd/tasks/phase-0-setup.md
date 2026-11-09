# Phase 0 — Repository setup

## Objective

Bootstrap the turno-barberia monorepo so Phase 1 (data model + availability engine) can start on a clean, documented, tested base.

## Problem / why

The product must live fully separated from Fulbbo (legal and code). The fastest safe base is a whitelist copy of Fulbbo's proven skeleton (same versions: Next 15.5, React 19.2, tRPC 11, Drizzle 0.43, Clerk 6, Zod 3), with no Fulbbo domain code. See `docs/evaluation-2026-11.md`.

## Scope

- In: monorepo root, tooling, `packages/ui`, `packages/db` skeleton, `packages/api` skeleton (tRPC + Clerk context + owner/barber capabilities + health procedure), `apps/nextjs` shell (Clerk, tRPC client, PWA), CI, docs/tests PR guard, CLAUDE.md per package, docs.
- Out: any domain schema or feature (Phase 1+), Expo, Mercado Pago, WhatsApp bot, discovery, any Fulbbo domain module.

## Constraints

- Fulbbo (`../fulbito`) is read-only. Never write there.
- No git commits (user instruction). `git init` only.
- Same dependency versions as Fulbbo unless a concrete blocker appears.
- Every feature merged via PR must be documented and tested — enforced by CI, not only by prose.
- TDD: strict mode on (source: global orchestrator config). Runner: Vitest.

## Tasks

| ID  | Task                                                                                                             | Route                                            | Status |
| --- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------ |
| T1  | Root monorepo: `git init`, package.json, pnpm-workspace, turbo.json, tooling/*, .gitignore, .nvmrc, .env.example | delegated (writer trigger: 2+ non-trivial files) | [x]    |
| T2  | `packages/db` skeleton: client, drizzle config, empty schema barrel, tests                                       | delegated                                        | [x]    |
| T3  | `packages/api` skeleton: trpc.ts with Clerk ctx, capabilities (owner/barber), root router with `health`, tests   | delegated                                        | [x]    |
| T4  | `packages/ui` copied from Fulbbo (shadcn base only)                                                              | delegated                                        | [x]    |
| T5  | `apps/nextjs` shell: Clerk middleware, layout, sign-in, tRPC client, PWA manifest/sw/offline, tests              | delegated                                        | [x]    |
| T6  | CI workflow + docs/tests PR guard script + PR template                                                           | delegated                                        | [x]    |
| T7  | CLAUDE.md (root + every package/app) + docs/ (architecture, ADR-0001, evaluation, contributing)                  | delegated                                        | [x]    |
| T8  | Verify: install, format, lint, typecheck, test, build; Fulbbo untouched                                          | parent                                           | [x]    |

## Pending on the user (cannot be done from code)

- Project name + domain purchase (blocks Clerk production).
- New Clerk application (Google login only, organizations enabled, membership limit ≥ 9).
- New Supabase project (enable `btree_gist` in Phase 1).
- New Vercel project + GitHub repo + branch ruleset with required checks.

## Acceptance criteria

- `pnpm install`, `pnpm format`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` pass locally with `.env.example` values.
- No Fulbbo domain code present (no field/match/reservation/complex/bot/discovery/mercado-pago).
- Every package and app has a CLAUDE.md; root CLAUDE.md states the documented+tested PR rule.
- Fulbbo working tree hash unchanged.

## Progress / evidence

T1–T8 done on 2026-11-03 (no commits, per user instruction; `git init -b main` only).

- `pnpm install`, `format`, `lint`, `lint:ws`: pass.
- `pnpm typecheck`: 10/10 (re-run by parent).
- `pnpm test`: pr-guard 9, db 2, api 18, nextjs 5 — all pass (re-run by parent).
- `pnpm build`: 3/3 with `.env` from `.env.example`.
- TDD RED observed for capabilities, health service and pr-guard (module-not-found before implementation). Health router test was written alongside, not RED first.
- Fulbbo working-tree hash identical before/after (`6bfda9b2…`), HEAD unchanged (`b292cba`).
- No Fulbbo domain identifiers in source (scan only hit the `matcher` keyword in middleware).

Decisions taken during setup:

- `eslint-plugin-react-hooks` pinned to 6.0.0 and `eslint-plugin-turbo` to 2.5.2 (the versions Fulbbo resolves; newer ones broke lint/typecheck).
- Middleware is private by default with an explicit public allow-list.
- `health.check` returns `{ status, timestamp }` with an injected clock to show DI.

Known gaps:

- `pr-guard` CLI never ran against a real PR (no remote yet); only its unit tests ran. It only blocks merges once it is a required check in the GitHub ruleset.
- `odd/**` counts as documentation for `pr-guard`, so updating a task file satisfies the doc rule.

## Next step

User-pending items above, then Phase 1 (data model + availability engine).
