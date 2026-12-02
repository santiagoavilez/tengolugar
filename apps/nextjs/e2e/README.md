# E2E (Playwright + Clerk)

Drives the real app in Chromium, signed in as a real Clerk **development** test user.

## Run

Prerequisites: Docker, and Clerk dev keys (`sk_test_` / `pk_test_`) in the root `.env`.

```bash
pnpm test:e2e                                  # root: brings up the test DB, then runs the suite
pnpm --filter @acme/nextjs test:e2e            # app only (test DB must be up: pnpm db:test:up)
pnpm --filter @acme/nextjs test:e2e:headed     # visible browser
pnpm --filter @acme/nextjs test:e2e:ui         # Playwright UI mode
```

First time only: `pnpm --filter @acme/nextjs exec playwright install chromium`.

Reports and screenshots land in `playwright-report/` and `test-results/` (gitignored). `pnpm test` (Vitest) never runs `e2e/*.spec.ts`.

## What global setup does (`global-setup.ts`)

1. Refuses to run unless the Clerk keys are `sk_test_` / `pk_test_`.
2. Creates the database `turno_barberia_e2e` in the test Postgres (port 5433) if missing and migrates it.
3. `clerkSetup()` fetches the Clerk testing token (bypasses bot detection).
4. Finds or creates the Clerk user `e2e-barber+clerk_test@example.com` through the Backend API and exports its id as `E2E_CLERK_USER_ID`.

## Why a separate database

The dev DB (5434) holds your local data and must never be wiped. The integration tests own `turno_barberia_test`. So e2e gets its own database inside the same throwaway container: no new container, no overlap with either.

## Writing specs

- Sign in with `signInAsE2EUser(page)` (`helpers/auth.ts`, email sign-in-token flow, no password).
- Call `resetUserData(requireE2EUserId())` (`helpers/db.ts`) to start from a clean account. It only deletes rows of that one user's account.
- Call `seedOnboardedBarber(requireE2EUserId())` instead when the spec only needs an onboarded barber (account + professional inserted directly, much faster than the wizard). It resets first, so it is scoped to that one user too.
- After `seedOnboardedBarber`, `seedService(userId, { name, durationMin, price })` adds an active service and `seedWeeklySchedule(userId)` opens the barber every day 09:00-13:00 + 16:00-20:00 (every weekday on purpose, so a spec can look at today or any date). Both resolve the e2e user's own account only.
- `seedProfileDetails(userId, { whatsapp, bio, locationName, locationAddress, city, province })` fills what the public page `/e2e-manuel` shows, and `seedBlock(userId, { startsAt, endsAt, note })` inserts a manual block (ISO instants with an explicit offset). `seedBreak(userId, { startsAt, endsAt })` inserts a break (schedule exception) the same way (see `agenda-history.spec.ts`). The anonymous visitor is the plain `page` fixture (no Clerk session); a signed-in barber at the same time needs their own context: `browser.newContext({ baseURL: BASE_URL })` + `signInAsE2EUser(page)` (see `public-booking.spec.ts`).
- `seedAppointment(userId, { startsAt, endsAt, createdAt, clientName, clientPhone? })` inserts a confirmed appointment with the barber's first service (seed one first) and returns its id; `createdAt` sets the booking lead time, and an optional `accessToken` lets the spec open `/reserva/{token}` (see `reschedule.spec.ts`). Seed bookings instead of booking through the page: the public create is limited to 5 per IP per hour and the suite already uses them. `readBooking(id)` returns its stored `status`, `attendance_marked_at`, `reminder_sent_at` and `reminder_channel` (see `attendance.spec.ts`, `reminders.spec.ts`).
- `seedDeposit(userId, { amount, alias })` turns the deposit on, so a public booking starts `pending_deposit`. `seedDepositProof(token)` stores a receipt on the booking behind a private-link token, as a successful upload would: the e2e server has fake Cloudinary credentials, so the real `POST /api/deposit-proof` cannot run here (it has route tests). The card's receipt image fails to load for the same reason (see `deposit.spec.ts`).
- `readWaitlist(userId)` returns the barber's waitlist entries (`client_name`, `client_phone`, `preferred_date`, `preferred_band`, `status`) with the channels each was told by (see `waitlist.spec.ts`). `resetUserData` deletes them first.
- A tap right after `page.goto(..., { waitUntil: "commit" })` can land before hydration and be lost: wrap it in `expect(async () => { click; expect(result).toBeVisible({ timeout: 2000 }) }).toPass()` (see `waitlist.spec.ts`).
- A spec that clicks a `target="_blank"` WhatsApp link routes `https://wa.me/**` to a stub (`context.route`) and closes the popup: the test checks where the link points, never loads WhatsApp.
- `seedPhoto(userId, photoPublicId)` sets the stored profile photo, and `readProfile(userId)` returns what the profile edit persisted (account + professional columns) so a spec can assert the database, not only the screen (see `profile-edit.spec.ts`).
- `readCatalog(userId)` returns the barber's services and weekly hours from the DB, and `stubCloudinary(page)` / `PHOTO` (`helpers/cloudinary.ts`) fake the browser's Cloudinary upload for a spec that goes through the onboarding photo (see `pre-signup-draft.spec.ts`: draft at `/empezar` signed out, then sign in and onboard).
- Server-side Cloudinary calls (deleting the previous photo) are NOT stubbed: the e2e server has fake credentials, so they fail with 401 and are only logged. `page.route` only intercepts browser requests.
- `resetUserData` deletes the user's rows table by table, children first (their FKs to `account` are restrict). A new table that points at the barber must be added to that list, or every spec's reset fails once a row exists (`notification` was added with the history feature).
- Dates are relative to today (`addDays(todayBA(), n)`), never fixed: "today" changes what the app renders, so a fixed date breaks the day it becomes today.
- Never delete or truncate rows you do not own: other specs share the database.
- An open sheet (booking details, create dialog) hides the rest of the page from the accessibility tree: close it and wait for `getByRole("dialog")` to be hidden before asserting on the agenda behind it (see `agenda-week.spec.ts`, which opens a booking's details sheet from the week view).
- Navigate with `page.goto(url, { waitUntil: "commit" })` and then wait for a concrete locator. Routes with Suspense/streaming never fire `domcontentloaded`, and `goto` hangs for the whole timeout.
- A spec must be able to fail: after writing one, break the asserted behavior once and confirm it goes red.

## Deposit lifecycle

Run only `deposit.spec.ts` with `pnpm --filter @acme/nextjs test:e2e deposit.spec.ts`. The spec checks the near-term WhatsApp offer, lazy expiry and the bearer-protected cron, the late receipt view, and the professional review actions. Dates use Buenos Aires time relative to the test run.

The test server uses fake Cloudinary credentials. For receipt scenarios, `seedDepositHold` creates the timed booking; `seedDepositProof(token, true)` seeds the committed free-slot late upload. Playwright checks the customer and agenda views; API tests cover the actual upload and slot transition. The real upload form stays unexercised on purpose: the route calls `https://api.cloudinary.com` from the server (hardcoded in `cloudinary-deposit-proofs.ts`), which `page.route` cannot intercept, and stubbing it would need a test-only branch in production code. Route and container tests cover the upload instead. `resetBookingRateLimit()` clears the e2e database's `bookingCreate:*` counters so the near-term scenario does not hit the 5/hour IP limit on repeated runs; the expiry scenario asserts the freed slot is bookable on the public page before the cron runs. The spec only checks WhatsApp link destinations.

## Gotchas

- Port: the app runs on **3100** (`E2E_PORT` in `test-config.ts`, used by both `webServer` and `baseURL`), never 3000. A server that is already on 3100 is reused, so stop it if it runs against another database. The dev server gets `POSTGRES_URL` forced to the e2e DB, so the `.env` URL is never used.
- WhatsApp codes are forced off (`WHATSAPP_BOOKING_CODE=false` in the `webServer` env), whatever the `.env` says: with them on, onboarding, profile edit and the waitlist wait for a code (and real Meta credentials would send paid messages). Booking specs seed a phone proof (`seedPublicPhoneProof`) instead.
- CI does not run e2e on pull requests: run the full suite locally before a PR that touches what the specs cover, or copy changes (landing H1, cron response) rot them silently.
- First visit to each route compiles it (turbopack cold start); timeouts are generous on purpose.
- Clerk dev instance must be reachable; on networks with TLS interception Clerk calls can fail with certificate errors.

### Locality fields

Onboarding requires a province from the 24-jurisdiction select and a free-text city. Municipal suggestions change with the province but do not restrict city input. Profile-edit coverage starts with a legacy account (NULL locality) and fills both fields before saving. `seedProfileDetails` leaves locality NULL when omitted; public-booking coverage supplies General Roca / Río Negro and checks the structured directions query. Country is always Argentina and is not stored. Booking snapshots and reservation pages are outside this feature.
