# ADR 0001: Base the repository on a whitelist copy of Fulbbo's skeleton

Status: accepted (2026-11-03). The "no Fulbbo code may be imported later" rule is superseded by [ADR 0005](0005-reuse-fulbbo-code.md); the skeleton decisions still stand.

## Context

The product must live fully separated from Fulbbo, legally and in code. Fulbbo already proves a stack and structure that fits (Next 15, React 19, tRPC 11, Drizzle 0.43, Clerk 6, Zod 3, Turbo + pnpm, Vitest, vertical-slice service layer, capability-based roles). Rebuilding the skeleton from scratch would cost days and reintroduce solved problems.

## Decision

Copy only skeleton and infrastructure, by whitelist, with the same dependency versions:

- Copied (and cleaned): `tooling/*` (eslint, prettier, tailwind, typescript, github setup action), `.nvmrc`, `.npmrc`, `.editorconfig`, the shape of `trpc.ts` and `capabilities.ts`, the tRPC client/server helpers, `env.ts` pattern, `packages/ui` base components, the CI job structure.
- Not copied: any domain code (fields, matches, reservations, sports complexes, WhatsApp bot, discovery, Mercado Pago, jerseys, friendships, notifications, places cache, reviews), the Expo app, branding, copy, legal pages, Sentry, Cloudinary, Upstash, the LICENSE file.
- The package scope stays `@acme/*` until the product name is decided; renaming is one find-and-replace.

## Consequences

- Fast start on a known-good, tested base.
- Update 2026-12-06: the founder is the sole owner of Fulbbo; no contract was signed and the former partners left, so Fulbbo carries no legal restriction on this repository (see ADR 0005).
- The repository is `UNLICENSED` and owes nothing to Fulbbo's license; no Fulbbo code may be imported later (rule in root `CLAUDE.md`).
- Some pinned plugin versions (`eslint-plugin-react-hooks`, `eslint-plugin-turbo`) match Fulbbo's resolved versions because newer ones break the lint/typecheck setup.
- Fulbbo is read-only reference material; nothing flows back.
