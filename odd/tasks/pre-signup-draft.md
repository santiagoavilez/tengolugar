# Pre-signup draft ("Armá tu agenda antes de registrarte")

Objective: a visitor builds a first draft (business, one service, hours) before signing up; after onboarding it is created in the new account.
Branch: `feat/pre-signup-draft` from `main`. Delivery: `single-pr` (the user split this task into its own PR). Test runner: Vitest (`pnpm test`).

## Specs

- **S1** Guided flow. "Agregá una sección o paso guiado (en la landing o en una ruta tipo `/empezar`) con 3 pasos como máximo:
  1. Nombre del negocio o rubro.
  2. Un servicio (nombre, duración y precio opcional).
  3. Días y franja horaria de atención.
  Al final: vista previa de cómo se vería su link y un CTA de registro."
  - Decision: new public route `/empezar` (added to the middleware's public pages and to `RESERVED_SLUGS`). The landing's trial CTAs keep going to `TRIAL_HREF`; one landing link points to `/empezar`.
  - The registration CTA goes to `TRIAL_HREF` (`/sign-in?prueba=1`), which already redirects to `/agenda` after sign-up.
- **S2** Storage. "Guardá el borrador en el cliente (localStorage, con try/catch) bajo una key versionada, por ejemplo `tl_onboarding_draft_v1`."
  - Validation reuses `CreateServiceSchema` / `CreateWeeklyScheduleSchema` rules from `@acme/db` (DRY).
- **S3** Hydration. "Después del registro, si existe el borrador: crealo en la cuenta usando los endpoints y servicios existentes, borralo del storage y mandá al usuario a su agenda con un aviso del tipo \"Ya cargamos tu servicio y tus horarios\"."
  - "Después del registro" = after `account.onboard` succeeds (the account and professional only exist then). Uses `service.create` and `schedule.setWeekly`.
  - Assumption: the draft's business name prefills the onboarding wizard's name field.
- **S4** Failure. "Si el borrador es inválido o falla la creación: no bloquees el alta. Seguí con el flujo normal y registrá el error." Logged with `Sentry.captureException`.
- **S5** Scope. "Mantenelo mínimo: un solo servicio. Nada de multi-servicio ni de bloqueos en esta PR." Out of scope: SEO, testimonials, pricing, redesign.
- **S6** Acceptance. "Flujo completo: armo el borrador → me registro → mi agenda ya tiene el servicio y los horarios." "Sin borrador, el registro funciona igual que antes." "Tests para: parseo y validación del borrador, y para la hidratación después del registro (caso feliz y caso de borrador inválido)."

## Tasks

| ID | Specs | Route | Status | Commit |
| -- | ----- | ----- | ------ | ------ |
| T1 | S2, S6 | delegated (Codex, user preference) | done | |
| T2 | S1, S5 | delegated (Codex, user preference) | done | |
| T3 | S3, S4, S6 | delegated (Codex, user preference) | done | |
| T4 | docs for S1-S4 | delegated (Codex, user preference) | done | |

- T1: `apps/nextjs/src/lib/onboarding-draft.ts`: schema, `readDraft` / `saveDraft` / `clearDraft` (try/catch), draft -> `CreateServiceSchema` input and `SetWeeklyScheduleSchema` rows. Tests: parse, validation, corrupt JSON, storage that throws.
- T2: `/empezar` page (3 steps + link preview + CTA), public route + reserved slug, one landing link. Component test.
- T3: hydration after `onboard` in `AgendaContainer` (testable function with injected ports), notice, name prefill. Tests: happy path, invalid draft, failed creation, no draft.
- T4: `docs/features/` guide, map entry, README "Run locally" note if needed.

## Log

- **L1** (2026-11-28, user's handoff, verbatim):
  "## Tarea 3: Armá tu agenda antes de registrarte (MVP)
  Problema: registrarse \"en frío\" es fricción. Que el usuario arme su primer caso, termine en el registro y que lo armado se guarde.
  - Agregá una sección o paso guiado (en la landing o en una ruta tipo `/empezar`) con 3 pasos como máximo:
    1. Nombre del negocio o rubro.
    2. Un servicio (nombre, duración y precio opcional).
    3. Días y franja horaria de atención.
    Al final: vista previa de cómo se vería su link y un CTA de registro.
  - Guardá el borrador en el cliente (localStorage, con try/catch) bajo una key versionada, por ejemplo `tl_onboarding_draft_v1`.
  - Después del registro, si existe el borrador: crealo en la cuenta usando los endpoints y servicios existentes, borralo del storage y mandá al usuario a su agenda con un aviso del tipo \"Ya cargamos tu servicio y tus horarios\".
  - Si el borrador es inválido o falla la creación: no bloquees el alta. Seguí con el flujo normal y registrá el error.
  - Mantenelo mínimo: un solo servicio. Nada de multi-servicio ni de bloqueos en esta PR."
- **L2** (2026-11-28) Exploration: `onboard` creates only Account + Professional (no services, no hours); no `/sign-up` page (Clerk `<SignIn withSignUp>` redirects to `/agenda`); every app route must be in `RESERVED_SLUGS` (test-enforced). Adding `empezar` to `RESERVED_SLUGS` would conflict with an existing professional slug `empezar` in production: check before deploy.
- **L3** (2026-11-28) Codex wrote T1-T3 then was killed by low memory before reporting; parent reviewed the diff and wrote T4 docs. A draft without price stores price 0 (`service.price` is NOT NULL). Focused tests green: onboarding-draft (17), draft-flow (1), agenda-container (4), db (155).
- **L4** (2026-11-28, user): "Está navegación no choca con alguien que se le cierre la sesión?" -> "Agregalo". Added: the final CTA signs out an open session (demo) first, like the demo bar; `/agenda` with an existing account deletes a leftover draft without importing it. Tests RED then GREEN (draft-flow, agenda-container).
- **L5** (2026-11-28, user): "Que quede andando e2e". Added `e2e/pre-signup-draft.spec.ts` (draft signed out -> sign in -> onboard -> notice + service and hours in DB + draft cleared). Green; red when hydration is broken; onboarding, landing and smoke-auth specs still green.
- **L6** (2026-11-28, user): "No hay ningún profesional que use empezar." Production slug check done; ready for PR.
