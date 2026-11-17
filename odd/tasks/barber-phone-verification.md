# BPV — Barber WhatsApp verification and one free trial per number

Objective: a barber proves their WhatsApp with a code before creating an account, and each verified number gets at most ONE free trial, even after the account is deleted. Stops multi-account abuse of the free trial.
Branch: `feat/barber-phone-verification` (from `main` a0792a3). Delivery: one PR into `main` with work-unit commits (same as ACCESS). Runner: Vitest (`pnpm test`; `pnpm test:integration` with `pnpm db:test:up`).
Implementation: delegated to Codex (user request, L3), one task at a time in the order below.

## Specs

- S1. Goal (user, L1): "validar el whatsapp del barbero al registrarse. ya que estoy usando la API de whatsapp podria mandarle un codigo, esto para evitar que haya barberos con multicuentas y abusen de la prueba gratuita."
- S2. Deleted accounts (user, L2): "si un barbero borra su cuenta y vuelve con el mismo whatsapp no vuelve con otra prueba. tiene que pagar"
  - New global table `trial_phone` (`phone` primary key, normalized `^549[0-9]{10}$` like `phone_verification_code`, `createdAt`). No `accountId` and no FK to `account`: it must survive account deletion. Document it as the one deliberate exception to "every table carries `accountId`" (it is anti-abuse data, not tenant data) in `packages/db/CLAUDE.md`.
- S3. Signup code (plan accepted in L3): the onboarding asks for a WhatsApp code before the account exists.
  - Reuse `createPhoneVerificationService` unchanged (3 codes/hour per phone, 10-minute code, 5 attempts, scrypt hash, `DeliveryUnconfirmedError` handling) with a NEW repository whose owner key is the Clerk `userId` instead of `accountId`. New tables `signup_phone_code` and `signup_phone_proof` (same columns and checks as `phone_verification_code`/`phone_verification_proof`, with `clerkUserId text not null` instead of `accountId`). The existing tables and the client flow do not change.
  - Same sender (`whatsAppCodeSender()` / template `booking_code`). Advisory lock key distinct from the client flow (e.g. `signup-phone-verification:${phone}`).
  - New `protectedProcedure`s on the account router (no account needed): `account.requestPhoneCode({ whatsapp })` and `account.verifyPhoneCode({ whatsapp, code })`. `whatsapp` uses the existing `WHATSAPP` Zod rule (normalizes to `549…`); input schemas live in `@acme/db` `schemas.ts`. `verifyPhoneCode` returns `{ proofToken, expiresAt, trialAvailable }`, where `trialAvailable` = the number is not in `trial_phone`.
- S4. Onboard gate: `account.onboard` takes `phoneProofToken?: string`. When the code is required (S8) and the token does not prove `(clerkUserId, whatsapp)`, it throws `PRECONDITION_FAILED` "Verificá tu WhatsApp con un código antes de crear tu cuenta." and creates nothing.
- S5. One trial per number, decided inside the SAME onboard transaction (concurrent signups with one number: exactly one gets the trial):
  - `insert into trial_phone ... on conflict do nothing returning phone`. Inserted → account as today (`trial`, `accessUntil = now + 30 days`).
  - Already there → the account is still created, but with NO trial: `accessStatus = 'suspended'`, `accessUntil = now`. Assumption (L3): `suspended` is what makes it read-only immediately with no grace days; `/admin` "+30 días" or "Reactivar" then turns it `active` when the barber pays. The existing banner ("Tu cuenta está en solo lectura" + WhatsApp link) applies unchanged.
  - The demo user (`isDemoUser`) never claims nor is denied a trial.
- S6. Edit profile (plan accepted in L3): changing the WhatsApp in "Editar perfil" also needs a code for the NEW number. `account.editProfile` takes `phoneProofToken?`; required only when the normalized number differs from the stored one (and S8 says the code is required). On success the new number is also inserted into `trial_phone` (`on conflict do nothing`; the account's access does not change). Same error message pattern: "Verificá tu nuevo WhatsApp con un código antes de guardarlo."
- S7. Backfill (plan accepted in L3): the migration inserts every existing `professional.whatsapp` matching `^549[0-9]{10}$` into `trial_phone` (`on conflict do nothing`), so current barbers cannot open a second trial with their number. Existing accounts keep their current access untouched.
- S8. Flag: the code is required when `WHATSAPP_BOOKING_CODE === "true"` (same flag and same reading style as `public-booking.router.ts` / `waitlist.router.ts`), never for the demo user. With the flag off the code is not asked, but S5 (one trial per number) still applies. Without WhatsApp credentials in development the sender logs the code to the console (existing behavior).
- S9. Onboarding UI (contact step, `apps/nextjs/src/app/agenda/_components/onboarding/contact-step.tsx`): when the code is required, "Enviar código" sends it and the existing code input pattern (`apps/nextjs/src/app/[slug]/_components/phone-code-form.tsx`, reuse or move it to a shared place, do not copy it) verifies it; the step cannot advance without a proof for the current number. Editing the number after verifying drops the proof. If `trialAvailable` is false, show before creating the account: "Este WhatsApp ya usó la prueba gratuita. Tu cuenta se va a crear en solo lectura hasta que actives un plan." The form needs to know whether the code is required: expose it the same way the public page learns `phoneCodeRequired` (server-provided, not a client env read).
- S10. Edit profile UI (`profile-edit-form.tsx` / `profile-container.tsx`): when the number changed and the code is required, ask for the code before saving, same component as S9.
- S11. Tests (CLAUDE.md strict TDD: RED first), through public interfaces:
  - service: onboard without/with invalid proof → PRECONDITION_FAILED and no account; valid proof → account; flag off → no proof needed; demo user exempt.
  - integration (real Postgres): new number → `trial` + `now+30d` and a `trial_phone` row; claimed number → `suspended`, `accessUntil = now`; two concurrent onboards with one number → exactly one `trial`; deleting the account keeps the `trial_phone` row; signup proof of user A does not prove user B; backfill SQL inserts existing numbers.
  - editProfile: same number → no proof needed (previous behavior pinned); new number → proof required; new number claimed.
  - web: contact step blocks without proof, shows the no-trial notice when `trialAvailable` is false; edit form asks for a code only when the number changed.
  - Dates follow the root CLAUDE.md "Dates in tests" rule (inject `now`, no literal "today").
- S12. Docs: update `packages/api` and `packages/db` CLAUDE.md where modules/tables are listed, README "Run locally" if a step changes, and add a row to `docs/production/READINESS_BACKLOG.md` (new ID `SEC-019`, P1, "one free trial per verified barber WhatsApp") with its status. Help text in the panel only if it mentions the signup steps.
- Out of scope: SMS/Clerk phone auth (rejected in L2 context: needs Clerk Pro and SMS fees, no WhatsApp), payments, admin UI changes, changing the client verification tables.

## Tasks

| ID  | Specs                 | Route            | Status  | Commit |
| --- | --------------------- | ---------------- | ------- | ------ |
| T0  | S2, S3, S7            | delegated: Codex | pending | `chore(db): generated migration for signup phone verification and trial_phone` (generated SQL + snapshot + journal, plus the backfill statement) |
| T1  | S2, S3, S7, S11, S12  | delegated: Codex | pending | `feat(db): signup phone verification tables and trial_phone` |
| T2  | S3-S8, S11, S12       | delegated: Codex | pending | `feat(api): signup WhatsApp code and one trial per number` |
| T3  | S9, S11               | delegated: Codex | pending | `feat(web): WhatsApp code in the onboarding contact step` |
| T4  | S6, S10, S11          | delegated: Codex | pending | `feat(web): code to change the WhatsApp in edit profile` |
| T5  | S12                   | parent           | pending | docs/backlog closing, if not already in T1-T4 |

Route evidence: the user asked to delegate implementation to Codex (L3). Parent verifies each slice (gate below) and owns git push/PR.

Gate before the PR: `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build`, `pnpm test:integration` (with `pnpm db:test:up`), `TZ=UTC TEST_SHIFT_DAYS=1 pnpm test`, `TZ=UTC TEST_SHIFT_DAYS=365 pnpm test`, `pnpm --filter @acme/pr-guard check main`. Use `--force` with turbo (memory: cached false OK).

Risk: item 1 (migration: three new tables + backfill insert, no change to existing rows), item 2 (signup gate and trial rule are anti-abuse/access control). Independent verifier required after Codex finishes.

## Log

- L1 (2026-11-17, user, verbatim): "hay algo mucho mas importante: validar el whatsapp del barbero al registrarse. ya que estoy usando la API de whatsapp podria mandarle un codigo, esto para evitar que haya barberos con multicuentas y abusen de la prueba gratuita."
- L2 (2026-11-17, user asked whether Clerk phone auth was easier): Clerk SMS codes need Pro ($25/mo) plus per-SMS fees ("International: market rate"), no WhatsApp channel, and do not remember a trial after the user is deleted (https://clerk.com/pricing.md). User, verbatim: "si un barbero borra su cuenta y vuelve con el mismo whatsapp no vuelve con otra prueba. tiene que pagar"
- L3 (2026-11-17, user, verbatim): "crea bien el plan de implementacion en odd y delegale la implementacion a codex." Plan accepted: code in onboarding, `trial_phone` table that survives deletion, code when changing the number, backfill of existing numbers, same flag. Open risk: with the flag ON, if `booking_code` is not approved in the real number's WABA nobody can sign up; confirm the template before turning it on in production.
