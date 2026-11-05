[x] de57895 |# Audit fixes — "fix now" items

## Objective

Apply the five "fix now" findings of the V1 T12 audit (see `odd/tasks/v1-barber-onboarding.md`) without changing behavior.

## Why

User approval on 2026-11-05. The findings break the root `CLAUDE.md` "Code principles" (DRY, YAGNI, typed tRPC routers) and will cost more once V2+ build on them.

## Scope

- In: the five items below, their tests and docs.
- Out: the "fix when touched" items (Cloudinary wiring, shared `notFound`, scope object, splitting `onboard`, `truncateAll` table list, `DEFAULT_TIMEZONE`). They ride with the slices that touch that code.

## Constraints

- Behavior-preserving refactor; no migration, no API contract change visible to the client except better types.
- TDD strict (Vitest). A refactor keeps tests green; where a fix changes validation (slug max length), a test proves the new rule first.
- Branch `fix/audit-now` from `feat/v1-barber-onboarding`; one work-unit commit per task.

## Tasks

| ID | Task | Route | Status |
|---|---|---|---|
| A1 | `schedule`, `service`, `health` routers: `satisfies TRPCRouterRecord` instead of a return annotation, so client types survive | delegated (writer, 5+ files) | [ ] |
| A2 | One slug rule: a single regex and `SLUG_MAX_LENGTH` (40) used by the DB schemas and the onboarding rules | delegated | [ ] |
| A3 | Delete unused schemas (`UpdateWeeklyScheduleSchema`, `UpdateScheduleExceptionSchema`, Create schemas only tests use) | delegated | [ ] |
| A4 | Remove dead `if (!row) throw INTERNAL` branches after inserts in schedule and service services | delegated | [ ] |
| A5 | Shared router-test setup `packages/api/src/testing/professional-caller.ts` used by the router tests that duplicate it | delegated | [ ] |

## Checks

`pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build` and `pnpm test:integration` (test DB on 5433).

## Progress / evidence

- 2026-11-05: branch `fix/audit-now` created from `feat/v1-barber-onboarding` (`dc13319`).
- 2026-11-05: A1 done (de57895): three routers use `satisfies TRPCRouterRecord`; typecheck green.
