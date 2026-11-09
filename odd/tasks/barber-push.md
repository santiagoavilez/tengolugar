# Push notifications to the barber (new and cancelled bookings)

Objective: the barber gets a push on their phone when a client books or cancels from the public page, reusing Fulbbo's web-push module (ADR 0005), improved where it has known defects.
Branch `feat/barber-push` from `main`. Delivery: one PR, one commit per layer (as slices 1–4). Test runner: Vitest (`pnpm --filter <pkg> test`), `pnpm test:integration`, Playwright `pnpm test:e2e`.

## Specs

- **S1** New booking: when a client books from `/{slug}`, the barber of that booking gets a push (client, service, day and time). Tapping it opens the agenda on that day.
- **S2** Cancellation: when a client cancels from `/reserva/{token}`, the barber gets a push. Tapping it opens the agenda on that day.
- **S3** Opt-in per device: the barber turns notifications on or off for the device they are on, from the app (`/agenda/perfil`). The page says when the browser cannot receive them (and, on iPhone, that the app must be installed on the home screen first).
- **S4** Reuse Fulbbo's push module, "mejorándolo si hay puntos de mejora" (L2). Improvements:
  - no hardcoded VAPID key fallback (Fulbbo ships one in the hook and in `sw.js`): without keys the feature is off, the server sends nothing and the card says so;
  - no debug `console.log` noise; no in-memory send rate limiter (a barber only receives their own events);
  - `sw.js`: drop the `clients.some(async …)` branch (always truthy, it posted a message to every tab) and the analytics stubs;
  - VAPID details set once per process, not on every send;
  - subscriptions belong to a barber (`accountId` + `professionalId`, composite FK) instead of a user; the endpoint stays unique and re-owned on subscribe; 404/410 deactivates it (kept from Fulbbo);
  - sending never fails or delays the booking beyond a fixed budget (bounded with a timeout, errors swallowed and logged).
- **S5** ADR 0005 replaces ADR 0001's "no Fulbbo code" rule (L2).
- Out of scope: pushes for the barber's own actions in the panel, reminders to clients, notification history/inbox, the shop owner's view.

## Tasks

| ID  | Specs                                                                                                                                                                                 | Route  | Status | Commit                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------ | ------------------------- |
| T1  | S5: ADR 0005, ADR 0001 status, rule lines in CONTRIBUTING, PR template, package CLAUDE.md files                                                                                       | inline | [x]    | 1ff247e                   |
| T2  | S3, S4: `push_subscription` table (account + professional composite FK, unique endpoint, isActive, index by barber) + migrations 0004-0005                                            | inline | [x]    | 477f4a1, 0d78740          |
| T3  | S1, S2, S4: api `push` module (subscribe/unsubscribe/publicKey for the signed-in barber), `web-push` sender with timeout, notify on public create and public cancel                   | inline | [x]    | c6fae8c, bdbaf31, 6e733e7 |
| T4  | S1–S4: `sw.js` push + notificationclick, `usePushNotifications` hook (resync on app open), card in `/agenda/perfil`, env vars, docs (README setup with VAPID keys, api/web CLAUDE.md) | inline | [x]    | (this commit)             |

Route evidence: no Writer trigger (units depend on each other: web needs the api, api needs the table), so the parent writes inline.
Risk: T2 item 1 (migration), T3 items 2 and 5 (authenticated subscribe endpoint, new dependency `web-push`), T4 item 5 (new env vars). Native review runs per commit when RDD assesses it due.
Forecast: about 900 authored changed lines, mostly tests.

## Log

- L1 (2026-11-06, the user, picking roadmap items): "Let's go with 2 and 3 first" (2 = tell the barber about new and cancelled bookings, 3 = WhatsApp reminder button; 3 is done in `feat/whatsapp-reminder`, 2d3b511).
- L2 (2026-11-06, the user): "Hace el nuevo adr que remplaza 001 y reutliza el módulo de push de fulbbo. Mejorando lo si hay puntos de mejora"
- L3 Context: the user owns both codebases; the partner negotiation behind ADR 0001 fell through.
- L4 Decision: browser endpoint rotation is handled by re-syncing the browser's current subscription every time the barber opens the app, instead of Fulbbo's `pushsubscriptionchange` route with a hardcoded key. Limit: after a rotation, pushes resume the next time the barber opens the app.
- L5 Review of T2 (2 lenses, approved): index by barber added (0005), schemas moved to T3, rebind rules carried into T3.
- L6 Review of T3 (3 lenses, approved, 6 warnings), all fixed in bdbaf31:
  - endpoints are allowed only on the push services' hosts, so the server never sends requests to a host a user picked;
  - a row is re-owned only when the keys match, so knowing an endpoint URL is not enough to take a device over;
  - every failed send is logged with its cause;
  - the visitor waits at most 3.5 s in total for the notice;
  - a partial VAPID config is logged.

  Its own review (2 lenses, approved) asked that a refused re-own not answer success; fixed in 6e733e7 (CONFLICT plus a log line). That commit was under the review budget.

- L7 Discovery: nothing registered `/sw.js` before T4, so the offline fallback was never active. The push hooks register it now.
- L8 Review of 6e733e7 + 40affc5 (raised with item 2; 2 lenses, approved, 4 findings), fixed in the next commit:
  - a tap whose open window is not controlled by the worker opens the day in a new window;
  - browser support is read after mount (no hydration mismatch);
  - a failed key lookup shows a retryable error, not "no están disponibles";
  - turning off unsubscribes the browser first, so a failed server step cannot be revived;
  - an iPad is told to install the app.
- L9 Verification:
  - Local: format, lint, typecheck, test (db 108, api 190, web 253), build, integration (db 32, api 60).
  - Real delivery to a phone needs VAPID keys in `.env`, which only the user can add, and it cannot run in CI.
- L10 Branch review (477f4a1..951c2e7, reliability, approved) warned that a failed device save left the browser subscribed, so a reload showed "on" with no server row; same after a VAPID key change. Fixed in the next commit:
  - a failed save drops the browser subscription too;
  - a subscription made with another key counts as off, is replaced on enable, and is not re-synced.
