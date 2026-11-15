# WhatsApp booking code

Objective: a public booking is created only after the client proves their WhatsApp number with a code sent by WhatsApp (ADR 0006, launch item 6). Branch `feat/whatsapp-booking-code` from `main`. Delivery: `ask-on-risk` (forecast ~800 authored lines, so slices). Test runner: Vitest (`pnpm test`, integration `pnpm test:integration` with `pnpm db:test:up`).

## Specs

- **S1** Requirement (ADR 0006): "a public booking is confirmed only after the client proves the phone number with a code sent by WhatsApp". The phone is verified BEFORE the booking is created; no unverified booking ever holds a slot.
- **S2** Code: 6 digits, sent with the Meta Authentication template `booking_code` (Spanish (ARG), "Copiar código"), valid 10 minutes ("le pongo caducidad al codigo? ... 10 minutos" as configured in the template). Stored only as a hash. At most 5 wrong attempts per code; after that a new code is needed. A new request replaces the previous code.
- **S3** Remember: "sí, recordalo 90 días". After a correct code the server returns a random proof token, stored hashed with the account, the phone and an expiry 90 days ahead. The browser keeps it in localStorage (same pattern as `turno:my-bookings`); while it is valid for that phone and barber, booking asks for no code.
- **S4** `publicBooking.create` requires a valid proof for `(account, clientPhone)`; without it, it refuses with a Spanish `TRPCError` and creates nothing. The proof is reusable until it expires; the existing cap of 2 upcoming bookings per phone and barber stays as is.
- **S5** Abuse limits: `requestCode` is rate limited per IP (new `RATE_LIMITS` rule) and per phone (at most 3 codes per phone per hour), because each WhatsApp message is paid.
- **S6** Sender port: `WhatsAppCodeSender` (`sendCode(phone, code)`) injected into the service. Real implementation calls the WhatsApp Cloud API with env `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`. Without env in development the code is logged to the server console (for `pnpm dev:local`); without env in production `requestCode` fails closed, never skips verification.
- **S7** UI: in the booking sheet, after name and WhatsApp, "Te mandamos un código por WhatsApp", a 6-digit input, "Reenviar código" and clear Spanish errors (wrong code, expired, too many attempts). Skipped when a valid proof for that phone is stored.
- **S8** Tenancy: every row carries `accountId` of the barber resolved from the slug on the server; a proof from one account never works for another (assumption: verification is per barber account, not global).
- **S9** Docs: `packages/api/CLAUDE.md` (procedures, rule), `apps/nextjs/CLAUDE.md`, README env vars, ADR 0006 status.

Assumption (user may override): demo accounts (`isDemoUser`) skip the code, so the demo never spends WhatsApp messages.

## Tasks

| ID | Specs | Route | Status | Commit |
| -- | ----- | ----- | ------ | ------ |
| T1 | S1-S9 (DB, API, UI, docs) | delegated (Codex), user request L5 | implemented; parent checks pending | |
| T2 | migration check, gates, commits | parent | pending | |
| T3 | independent verification (risk item 2) | delegated verifier | pending | |

Route evidence: the user asked to delegate the implementation to Codex (L5); one writer for the whole dependent chain DB -> API -> UI. Risk: item 2 (security guard on public booking) -> independent verifier at the feature end.

## Log

- L1 (2026-11-15, user): "Quiero hacer la confirmación de WhatsApp con el código para cada reserva. Cómo arrancamos"
- L2 (2026-11-15): Meta app created under portfolio "Santiago Avilez Ariza" (not Fulbbo); test number sends `hello_world`-style template OK ("me llego el mensaje desde +1(555)146861 \"order confirmed\"").
- L3 (2026-11-15, user): "le pongo caducidad al codigo? cuanto en caso de que si sí, recordalo 90 días". Decided: 10 minutes, remember 90 days.
- L4 (2026-11-15): map of the current flow: `booking-flow.tsx:118-155`, `client-form.tsx`, `public-booking.router.ts:43`, `insertWithPhoneLimit` (`public-booking.repository.ts:148`), `WHATSAPP` schema (`packages/db/src/schemas.ts:223`), rate limit fixed 1-hour window per IP, tRPC context has no cookies (so proof travels as input from localStorage), next migration `0020`.
- L5 (2026-11-15, user): "delega a codex la implementacion cuando arranques"
- L6 (2026-11-15): T1 started with a service test for S2 (six digits, hash-only storage, ten-minute expiry). Vitest failed before collecting tests (`spawn EPERM` in esbuild); native config loading with Node type stripping also failed in Vite's Windows realpath helper (`spawn EPERM`). Strict TDD stopped production implementation: no S1-S9 acceptance criterion is complete and no RED/GREEN behavior result exists. `pnpm format:fix` passed. The unfinished test was moved outside the worktree to `%TEMP%/booking-code-evidence/phone-verification.service.test.ts`; final lint (with existing warnings) and typecheck passed. Normal and UTC +1/+365-day test runs failed at startup. Docker server access was denied, so integration tests were not run. Evidence logs are outside the worktree at `%TEMP%/booking-code-evidence/`. No migration, e2e adaptation, commit, or push was made; T2 and T3 remain pending.
- L7 (2026-11-15): The user revised execution ownership: author tests before implementation, but run no pnpm, Node, Vitest, Docker, formatter or generator in this session. The parent owns observed RED/GREEN, migration generation and every executable check outside the restricted session. L6 results describe the earlier blocked attempt, not verification of the implementation below.
- L8 (2026-11-15): T1 authored for S1/S4 (proof guard before availability/insertion; existing two-booking cap and conflicts preserved), S2 (six random digits, salted scrypt hashes, ten-minute expiry, five wrong attempts, replacement and single consumption), S3 (hashed random ninety-day proof and localStorage), S5 (request/verify IP rules plus serialized rolling account/phone send budget), S6 (injected Meta sender, development console fallback, production fail-closed), S7 (code input, resend, remembered-proof skip and Spanish errors), S8 (slug-resolved account on every verification operation), and S9 (API/web/DB guidance, README env/local run instructions, ADR status). New service, sender, router, repository/integration, storage and UI tests were authored before their corresponding implementation; no new RED/GREEN result is claimed. Public-booking and notification e2e now seed tenant-scoped hashed proofs via `seedPublicPhoneProof`, without paid sends or plaintext stored codes; reset deletes the new account-owned rows. **parent: run pnpm db:generate**; schema only, no handwritten migration. T1 is implemented; parent checks pending. T2/T3 remain pending; no commit or push.
- L9 (2026-11-15): Static readback found an unfinished configuration prerequisite outside the allowed edit surfaces: `turbo.json:54-73` (`globalEnv`) lacks `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN`; `tooling/eslint/base.js:57` enables Turbo's recommended env rules. Parent must obtain authorization to add those two env names to `turbo.json` before relying on Turbo task env propagation or claiming lint completion. No rule was suppressed and that file was not edited.

### Parent-owned RED/GREEN map

Tests below were authored before the corresponding logic. Execution, migration generation, formatting and all runtime results remain pending with the parent.

| Specs | Test file | Exact test names |
| --- | --- | --- |
| S2 | `packages/api/src/modules/phone-verification/__tests__/phone-verification.service.test.ts` | `sends six digits and stores only a salted hash with ten-minute expiry`; `generates exactly six random decimal digits by default`; `rejects a wrong or expired code and locks after five wrong attempts`; `replaces the previous code and consumes the successful code exactly once` |
| S3/S8 | Same service test file | `returns a random reusable proof stored hashed for ninety days and scoped to account and phone` |
| S5/S6 | Same service test file | `allows only three sent codes per account and phone in a rolling hour`; `does not persist a sent code when the sender fails`; `fails closed in production without WhatsApp credentials and stores no code` |
| S6 | `packages/api/src/modules/phone-verification/__tests__/whatsapp-code-sender.test.ts` | `sends the es_AR authentication template with body and copy-code button`; `rejects non-2xx responses without logging credentials`; `fails closed without either production credential but logs codes in development` |
| S1/S4/S8 | `packages/api/src/modules/public-booking/__tests__/public-booking.service.test.ts` | `refuses missing, expired and other-account proofs before creating or holding a slot`; `resolves the account from the slug for code requests and verification`; `retains the two-booking phone cap and slot conflicts after verification` |
| Demo | Same public-booking service test file | `skips proof and paid messages only for the server-resolved demo user` |
| S4/S5/S8 | `packages/api/src/modules/public-booking/__tests__/public-booking.router.test.ts` | `normalizes code inputs, strips tenant ids and rate limits request and verify separately`; `forwards the proof token only as booking input` |
| S1-S6/S8, real Postgres | `packages/api/src/modules/phone-verification/__tests__/phone-verification.repository.integration.test.ts` | `serializes paid requests and wrong attempts while isolating verification rows by account`; `rolls back failed sends without invalidating the last delivered code`; `requires a live tenant proof before booking and retains phone caps and slot conflicts` |
| S3/S7 | `apps/nextjs/src/lib/phone-proofs.test.ts` | `remembers proof only for its barber and normalized phone until expiry`; `ignores malformed or inaccessible storage without breaking booking` |
| S3/S7 | `apps/nextjs/src/app/[slug]/__tests__/booking-flow.test.tsx` | `books: validates the form, sends the normalized request and opens the booking's own page` (stored-proof skip); `asks for a six-digit WhatsApp code before creating, resends and remembers the proof`; `shows the code refusal: %s` (cases `El código es incorrecto`, `El código venció`, `Llegaste al máximo de intentos`); `shows request failures and retries without holding a slot`; `forgets a server-rejected stored proof and returns to verification`; `skips the code for the server-marked demo profile` |
| Demo reset | `packages/api/src/modules/demo/__tests__/demo.repository.integration.test.ts` | `deletes verification rows only for the replaced demo account` |
- L8 (2026-11-15, parent): migration 0020_phone_verification generated; turbo.json globalEnv adds WHATSAPP_PHONE_NUMBER_ID and WHATSAPP_ACCESS_TOKEN; fixed 2 lint errors in the API fake. Observed: format:fix ok, lint ok (pre-existing warnings), typecheck ok, pnpm test ok (db 139, api 409, nextjs 534). Not run (stopped by low system memory): TEST_SHIFT_DAYS=1/365, test:integration, e2e. RED on the base not observed.
