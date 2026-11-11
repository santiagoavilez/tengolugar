# Live demo

Objective: anyone can try the real public page and the real barber panel of a demo barber, without signing up. Branch `feat/live-demo` (stacked on `feat/landing-legal`). Delivery: `ask-on-risk`. Test runner: Vitest (unit + integration on Postgres 5433), Playwright e2e.

## Specs

- S1. Demo barber: one Clerk user (id in `DEMO_CLERK_USER_ID`) owns an individual account whose public page is `/demo`. Without the variable the demo is off and nothing else changes.
- S2. Reset: a daily cron (`/api/cron/reset-demo`, `CRON_SECRET`) deletes everything of the demo account and seeds it again: services, weekly hours, an upcoming day off, bookings (past ones marked attended or no-show, today and the next days confirmed, a manual block), waitlist entries and notifications, all relative to "today" in the account zone. It refuses to touch a `demo` slug owned by another user.
- S3. Panel entry: `/probar` signs the visitor in as the demo user with a one-time Clerk sign-in token (`createSignInToken`, then `signIn.create({ strategy: "ticket" })`) and opens `/agenda`. Signed in as someone else: no switch, a link to their agenda. Demo off: the page says the demo is not available.
- S4. Guards (server): for the demo user, photo upload, profile and settings edits, service create/update/activation and push subscriptions are refused with a Spanish message. Hours, bookings and attendance stay usable: they are the demo. Visitor-entered phones are masked in booking and waitlist responses; seeded contacts remain visible.
- S5. Banners: `/demo` shows "Demostración" with links to the panel (`/probar`) and to create an account; the panel shows that it is the demo, that data resets every night, and a "Crear mi agenda" exit that signs out.
- S6. Landing: a CTA to the demo next to "Crear mi agenda".
- User request (verbatim, L1): "dale, avanzá con la demo con Clerk".

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1, S2 | inline | done (unit 16, integration 93, gate green) | see log |
| T2 | S3, S4 | inline (Risk: item 2, own commit) | done (api 301, guard teeth checked, gate green) | see log |
| T3 | S5, S6 | inline | done (web 413, gate green) | see log |

Route evidence: units run one after another in this session; no parallel writers (shared files: `trpc.ts`, `account.service.ts`).

## Log

- L1 (2026-11-10, user): "dale, avanzá con la demo con Clerk". Context from the same conversation: "sobre todo la demo es lo que más valor veo"; the competitor (Chairfy) shows a demo shop and a panel; the user asked whether a front-end mock in localStorage was easier than a Clerk demo session; recommendation accepted: Clerk session + nightly reset (real code, no duplicated logic).
- L2: Clerk APIs verified in installed packages: `@clerk/backend` `signInTokens.createSignInToken({ userId, expiresInSeconds })`; client `SignInCreateParams` accepts `{ strategy: "ticket", ticket }`.
- L3: Manual setup the user owns: create the demo user in the Clerk dev and prod instances and set `DEMO_CLERK_USER_ID` locally and on Vercel.
- L4 (2026-11-10): independent verifier (read-only): S1-S5 PASS, S6 PARTIAL (landing links to /demo are unconditional; with the demo off /demo is 404, accepted: production sets the variable). No blockers. Suites observed by the verifier: api 302, integration 93, web 413. Advisories: `demo` slug was claimable by a real barber (fixed: `signupSlugProblem`, next commit); no rate limit on `demo.startSession` (ADR 0006 item 2, abuse limits); a booking cancelled from the shared panel can push to clients who joined /demo's waitlist with push (existing waitlist behaviour, opt-in on the demo page).
- L5 (2026-11-10): Gentle AI review (risk, resilience, reliability) approved and acknowledged (lineage review-0d65e7a810387bd2) over 8c72014..17d362c. Applied: cron logs a failed reset, /demo banner warns that other visitors see what you type, env stub cleanup. Not applied (user decisions / follow-ups): visitors can write service names shown on /demo until the nightly reset; visitor phone numbers visible to other visitors in the panel; no rate limit on `demo.startSession` (ADR 0006 item 2); landing hero lost the "Cómo funciona" link; a barber who already owns slug `probar` would lose that link. False positive: booking reminders cascade with their bookings (migration 0007).
- L6 (2026-11-10, user): "entre a la demo pero no me deja subir la foto y no puedo terminar el onboarding". Cause: the demo user entered before any seed, so the panel showed onboarding, which the demo cannot finish (photo upload is refused). Fix: `demo.startSession` seeds the demo account first when it does not exist (unit 7, integration 94).
- L7 (2026-11-10, user): "slug \"demo\" belongs to another user". Cause: the local dev DB still had the demo seeded for the fake id `user_demo_local` from the local check (L4 run); the slug guard refused to overwrite it, as designed. Removed that local-only account (187 fake bookings) from the dev DB. The raw English error reached the visitor because the first seed ran outside the error wrapper: now any failure in `startSession` shows "No pudimos abrir la demo. Probá de nuevo en un momento." and is logged.
- L8 (2026-11-10, user): "en la pagina de reserva cuando se hace el succes se pierde el header de la demo con la navegacion a el panel del barbero". Cause: a successful booking navigates to /reserva/{token}?nuevo=1, which did not know the booking was the demo's. Fix: `publicBooking.get` returns `isDemo` (Clerk id selected outside `professional`, never sent) and the reservation page shows the public DemoStrip above the confirmation and the booking view (api 307, web 415, integration 94).
- L9 (2026-11-10, user): "Anota como follow up que en clerk hay que cargar el demo user en producción porque actualmente no hay instancia de producción ya que no hay dominio comprado. Así que la demo funciona en desarrollo pero no en prod cuando compre el dominio". Follow-up recorded in README "Pending on the project owner": create the demo user in the Clerk production instance once the domain exists, set DEMO_CLERK_USER_ID in Vercel Production, redeploy.
- L10 (2026-11-11, user decision): block service create/edit in the demo; mask visitor phone numbers (seeded contacts stay visible); restore the landing hero's "Cómo funciona" link; keep the footer year build-time generated. Implemented across db3028a, 7e6e738, and 7a66ea1. Gentle AI review (lineage review-c2f88abeaa67ac01) over 17d362c..7a66ea1 was approved and acknowledged.
