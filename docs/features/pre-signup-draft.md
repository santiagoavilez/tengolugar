# Pre-signup draft (`/empezar`)

A visitor can build a first draft of their agenda before signing up, so signing up is not a cold start.

## Flow

1. `/empezar` (public, `noindex`) asks for at most three things: the business name or trade, one service (name, duration, optional price) and the days plus one time range. A "← Volver al inicio" link at the top goes back to the landing.
2. Each step is saved in the browser under `tl_onboarding_draft_v1` (`apps/nextjs/src/lib/onboarding-draft.ts`). Every `localStorage` access is wrapped in `try/catch`; a browser that refuses storage still sees the flow.
3. The last screen previews the link (`{host}/{slug}`, marked as not reserved yet) and links to the trial sign-in (`TRIAL_HREF`).
4. After sign-up the user lands on the onboarding wizard as usual. A valid draft prefills its name (and the slug derived from it).
5. When `account.onboard` succeeds, `hydrateDraft` creates the service (`service.create`) and the week (`schedule.setWeekly`, one row per chosen day), deletes the draft and the agenda shows "Ya cargamos tu servicio y tus horarios".

## Failure rules

- No draft: onboarding is exactly as before; nothing is called.
- Invalid draft (corrupt JSON, other version, bad times): reported to Sentry without its content, deleted, onboarding continues.
- A failed creation is reported and never blocks onboarding; the user reaches the agenda and can add the service and hours by hand.
- An open session (the demo panel, or a professional who is signed in) is signed out by the final CTA before it goes to sign-in, as the demo bar does; otherwise sign-in would land back in that session.
- A professional who already has an account never imports a draft: `/agenda` deletes any leftover draft once `account.me` returns an account (`setWeekly` replaces the whole week, so importing would overwrite real hours).
- A service without a price is stored with price 0 (`service.price` is `NOT NULL`).

## Scope

One service and one time range only. No multi-service, no blocks. `empezar` is in `RESERVED_SLUGS` because it is an app route.

## Tests

Unit: `lib/__tests__/onboarding-draft.test.ts`, `empezar/__tests__/draft-flow.test.tsx`, `empezar/__tests__/start-page.test.tsx`, `agenda/__tests__/agenda-container.test.tsx`. End to end: `e2e/pre-signup-draft.spec.ts` builds the draft signed out, signs up, onboards and checks the service and hours in the database.

## Run locally

`pnpm dev:local`, open `/empezar` signed out, build a draft, sign up with a new user and finish onboarding: the agenda has the service and hours.
