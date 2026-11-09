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

| ID  | Task                                                                                                                       | Status |
| --- | -------------------------------------------------------------------------------------------------------------------------- | ------ |
| T1  | `Card` shell, header (brand + `Paso n de total` badge), icon stepper with progress bar, step transition, footer with icons | [x]    |
| T2  | Review as client-facing preview (photo + name + link, rows in `<dl>`), intro with subtitle, slug prefix height             | [x]    |
| T3  | Tests (`step-progress`, step `icon`/`label`) and checks                                                                    | [x]    |

## Verification

See results appended by the parent after the final run.

Results (2026-11-05): `pnpm --filter @acme/nextjs test` 11 files / 44 tests passed; `typecheck` clean; `lint` clean; `pnpm run format` 8/8 tasks successful. RED observed first: 4 failures (3 in `step-progress.test.tsx`, 1 in `onboarding-steps.test.ts`).

## Round 2 — fixes from e2e

| ID  | Task                                                                                                                                                                        | Status |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| R1  | Stale validation errors: wizard `validate` marks the step's fields touched before `trigger`, so `onTouched` re-validates on change; auto-filled slug validates when touched | [x]    |
| R2  | Swallowed first "Siguiente" click: gone with R1 (one click advances; retry + `bug` annotation removed from the e2e)                                                         | [x]    |
| R3  | Brand removed from the card header; `Paso n de total` badge kept (right-aligned, once)                                                                                      | [x]    |
| R4  | Sticky footer: `pb-28` on content (mobile) + `scroll-mb-28` on inputs/textareas; e2e asserts the focused link field sits above the footer                                   | [x]    |
| R5  | `NEXT_PUBLIC_APP_URL` = e2e base URL in `webServer.env`; spec asserts `localhost:3100/manuel-perez`                                                                         | [x]    |

Results (2026-11-05):

- RED: new unit test "clears the step 1 errors..." failed before the fix; e2e (retry removed, error-gone assertions added) failed on `toBeHidden` for "Ingresá tu nombre" on mobile and desktop.
- GREEN: `pnpm --filter @acme/nextjs test` 11 files / 46 tests passed; `typecheck`, `lint`, `format` clean; `test:e2e` 4/4 passed, three consecutive runs.
- Teeth: removing only the touch loop turns the new unit test and both onboarding e2e runs red; restored.
- Note: mobile screenshots are now viewport shots scrolled to the bottom (fullPage distorts a sticky footer).
