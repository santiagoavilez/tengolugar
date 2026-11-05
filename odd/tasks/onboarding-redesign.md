# Onboarding redesign (visual only)

## Objective

Restyle the barber onboarding wizard (card container, icon stepper, review preview, welcoming intro) without changing behavior, validation, data flow or a11y.

## Scope

- In: `apps/nextjs/src/app/agenda/` onboarding (shell, stepper, step config, review section, intro, tests).
- Out: the agenda/profile summary and shop accounts (follow-up for 2026-11-06). No API, schema or hook changes, no new dependency.

## Constraints

- Spanish voseo copy, English code. Icons only from `@radix-ui/react-icons`.
- TDD strict, Vitest + Testing Library. Route: delegated writer.

## Tasks

| ID | Task | Status |
|---|---|---|
| T1 | `Card` shell, header (brand + `Paso n de total` badge), icon stepper with progress bar, step transition, footer with icons | [x] |
| T2 | Review as client-facing preview (photo + name + link, rows in `<dl>`), intro with subtitle, slug prefix height | [x] |
| T3 | Tests (`step-progress`, step `icon`/`label`) and checks | [x] |

## Verification

See results appended by the parent after the final run.

Results (2026-11-05): `pnpm --filter @acme/nextjs test` 11 files / 44 tests passed; `typecheck` clean; `lint` clean; `pnpm run format` 8/8 tasks successful. RED observed first: 4 failures (3 in `step-progress.test.tsx`, 1 in `onboarding-steps.test.ts`).
