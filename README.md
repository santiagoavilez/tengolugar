# Tengo Lugar

[Leer en castellano](README.es.md)

Appointment scheduling for businesses that work strictly by advance booking: nail studios, hair salons, beauty centers, massage, barbershops, and independent professionals (manicurists first). Owners manage staff, services and availability, professionals manage their own agenda, and customers book a free slot from a public link. It runs as a managed service at [tengolugar.com](https://tengolugar.com); this repository is its full source.

Stack: Next.js 15, React 19, tRPC 11, Drizzle + PostgreSQL (Supabase), Clerk, Turbo + pnpm, Vitest. Start with the [ten-minute tour](docs/start-here.md), then [CLAUDE.md](CLAUDE.md) (architecture and rules) and [docs/](docs/README.md).

## Status and limitations (beta)

- Built for the Argentine market: the UI, messages and WhatsApp templates are in Spanish (Argentina), and accounts use the Argentina time zone.
- Payments happen outside the app (cash or transfer). The paid plan and access period are set by hand in `/admin`.
- Sign-in is Google only, through Clerk.
- Self-hosting is not a supported product ([ADR 0010](docs/adr/0010-managed-saas-open-source-model.md)): you can run everything locally, but a production deployment needs your own provider accounts (below) and the operations in the [runbook](docs/production/OPERATIONS_RUNBOOK.md).
- Expect breaking changes: there are no versioned releases yet.

## Provider accounts

None is needed for the tests, the local gate or the public pages ([CONTRIBUTING](CONTRIBUTING.md#fresh-setup-no-provider-accounts)). Each one turns on part of the app; free tiers are enough to develop.

| Provider                      | Turns on                                                   | Required in production                 |
| ----------------------------- | ---------------------------------------------------------- | -------------------------------------- |
| Clerk                         | Sign-in, the `/agenda` panel, shop organizations           | yes                                    |
| PostgreSQL (Supabase in prod) | Everything; Docker locally                                 | yes                                    |
| Cloudinary                    | Profile and gallery photos, deposit receipts               | yes                                    |
| Meta WhatsApp Cloud API       | Booking codes and day-before reminders                     | only with `WHATSAPP_BOOKING_CODE=true` |
| Google Maps                   | The map on public pages                                    | no                                     |
| Web Push (VAPID keys)         | Push notices for professionals and clients                 | no                                     |
| Sentry                        | Error tracking and CSP reports                             | no                                     |
| OpenAI-compatible LLM API     | The agenda copilot ([setup](docs/agenda-copilot-local.md)) | no                                     |
| Vercel                        | Hosting and cron jobs                                      | the deploy workflow assumes it         |

## Setup

Requirements: Node >= 22.14 (`.nvmrc`), pnpm 10.6.3, Docker.

```bash
pnpm install
cp .env.example .env        # placeholders run the tests and public pages
pnpm dev:local              # local Postgres in Docker + http://localhost:3000
```

What works without provider accounts, and what each one adds: [CONTRIBUTING.md](CONTRIBUTING.md#fresh-setup-no-provider-accounts). Bugs and ideas: open an issue. Vulnerabilities: [SECURITY.md](SECURITY.md), never a public issue.

## Run locally

Everything runs against a local Postgres in Docker; Supabase is never touched.

Prerequisites: Docker, pnpm, Clerk **development** keys in `.env` (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`; Google login enabled in Clerk) and Cloudinary credentials (see [Cloudinary setup](#cloudinary-setup)).

```bash
pnpm install
pnpm dev:local              # starts the dev DB, migrates it, runs Next
```

Open http://localhost:3000, click "Ingresar", sign in with Google and you land on `/agenda`: create your account (photo, name, public link, WhatsApp, address) and see your profile. The photo is required; accounts use the Argentina time zone.

`dev:local` forces `POSTGRES_URL=postgres://postgres@localhost:5434/turno_barberia_dev`, which wins over whatever `.env` says. Data persists between runs (`pnpm db:dev:down` stops the container and keeps the volume). Reset the dev DB with `docker compose -f docker-compose.dev.yml down -v`.

Try reschedule and the cancellation window: book a slot on your own page (`/{your-link}`) from a private window, open "Ver o cancelar mi turno" and use "Reprogramar". In the panel, Ajustes -> Horarios -> "Plazo para cancelar o reprogramar" sets the window; a booking closer than that shows the window message and no cancel or reschedule buttons.

Quality gate: `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build`.

## WhatsApp booking codes

A public booking now verifies the client's phone before creating a booking or holding a slot. The six-digit code expires after ten minutes and is locked after five wrong attempts; a verified browser remembers that phone with that barber for ninety days. Demo accounts skip this step. Clearing browser storage or using another browser requires a new code.

The step is behind a feature flag: it runs only with the server variable `WHATSAPP_BOOKING_CODE=true`. Unset or `false` books without a code, as before; any other value fails the build. Turn it on only once the credentials below are set.

For local development, set `WHATSAPP_BOOKING_CODE=true`, leave the following variables unset and read the code in the `pnpm dev:local` server console. For production set BOTH server-only variables:

```dotenv
WHATSAPP_PHONE_NUMBER_ID=...
WHATSAPP_ACCESS_TOKEN=...
```

Use this product's WhatsApp Cloud API number and an access token authorized for it. Meta must approve the `booking_code` authentication template in Spanish (Argentina), language `es_AR`, with a body code and copy-code button. Missing credentials in production, a non-2xx response or timeout refuses the request; verification is never silently bypassed. Never put the access token in a `NEXT_PUBLIC_` variable or commit it.

The same flag turns on the automatic day-before reminder: the daily cron (`/api/cron/booking-reminders`) sends the `booking_reminder_v2` utility template (`es_AR`) to tomorrow's clients who booked from the public page at least 48 h ahead and have no push reminder. Create it in WhatsApp Manager with the body `Hola {{1}}, te recordamos tu turno de {{2}} el {{3}} a las {{4}} con {{5}} en {{6}}.` / `Si necesitás ayuda, escribinos al {{7}}.` / `Si no podés ir, cancelalo desde el botón así se libera el lugar.` (client, service, date such as `martes 25/11`, time, professional, address, professional's WhatsApp), a custom validity period of about 12 h, and a "Visit website" button with the dynamic URL `https://tengolugar.com/reserva/{{1}}`. While it is not approved (or Meta answers a send with an error), the claim is released so the booking returns to the barber's "Recordatorios para mandar hoy" list; release is retried once if needed. A send Meta never answered (timeout, abort, dropped connection) keeps the claim because Meta may have delivered the reminder, avoiding a duplicate manual send. To try it locally: flag on, credentials unset, then `curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/booking-reminders` and look for the non-sensitive reminder marker in the server console.

Try it locally: book on a non-demo `/{slug}`, enter name and WhatsApp, copy the logged code, verify it, then book again with the same phone to exercise the saved proof. Resend replaces the old code. Limits are ten code requests per IP per fixed hour and three delivered codes per account/phone per rolling hour, plus thirty verification attempts per IP per fixed hour.

Booking e2e tests use seeded hashed proofs rather than paid Meta sends.

## E2E

Playwright signs in as a real Clerk dev test user against a separate database on the test Postgres. Run `pnpm test:e2e`; see [apps/nextjs/e2e/README.md](apps/nextjs/e2e/README.md).

## Public map setup

The public barber page uses an interactive Google map with one shop marker. POIs/transit are hidden by the published cloud style linked to your map ID, not by inline code. Set the optional `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` and `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` after following [Google Maps setup and cost controls](docs/google-maps-setup.md). Without either setting, the address and "Cómo llegar" link still work without loading Maps. No runtime SDK package is installed. Complete structured addresses are a [P0 follow-up](odd/tasks/public-page-redesign.md#highest-priority-follow-up-p0).

## Cloudinary setup

Profile photos are uploaded from the browser straight to Cloudinary with parameters signed by the server (`account.signPhotoUpload`).

1. Create a **new** Cloudinary account for this product (do not reuse any other project's account).
2. In the Console, Settings -> API Keys, copy the cloud name, API key and API secret into `.env`:

   ```bash
   CLOUDINARY_CLOUD_NAME=...
   CLOUDINARY_API_KEY=...
   CLOUDINARY_API_SECRET=...
   CLOUDINARY_FOLDER=dev                       # "prod" in production
   NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME=...       # same as CLOUDINARY_CLOUD_NAME (public)
   ```

3. Restart `pnpm dev:local`. Photos land under `{CLOUDINARY_FOLDER}/professionals/{clerkUserId}/avatar/` (profile) and `.../gallery/` (public page gallery); the folder keeps dev and production assets apart.

Without these variables the app still builds and runs, but uploading a photo fails with "La subida de fotos no está configurada". The browser shrinks every photo to a JPEG of at most 2000 px before uploading it; one it cannot read (HEIC on desktop Chrome) goes as is, up to the 10 MB of Cloudinary's free plan. Cloudinary stores them resized to at most 2000 px either way (signed by the server).

## App updates (installed PWA)

The agenda checks `/api/version` on opening, when it returns to the foreground,
and every five minutes while visible. A different deployment shows an update
notice; **Actualizar** performs a full page reload only when the barber chooses
it. Save unfinished changes first. No reinstall is needed on iPhone or Android.

In Vercel, keep **Automatically expose System Environment Variables** enabled.
The endpoint reads `VERCEL_DEPLOYMENT_ID`; the client compares it with
`NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID`, embedded at build time. Deployment IDs also
detect rebuilds of the same commit and rollbacks. The endpoint and requests are
uncached and use the current origin, not an immutable deployment URL. Missing
IDs (local development), offline errors and invalid responses are ignored.
Only one check runs at a time and it gives up after 10 seconds; once an update
is found, checks stop. Only the Next.js `build` task lists the IDs
(`apps/nextjs/turbo.json`), so other Turbo tasks keep their cache across deploys.

To check locally, set both IDs to `dpl_local` in the root `.env`, start
`pnpm dev:local`, and open `/api/version` (it returns `{ "v": "dpl_local" }`).
To verify a real update, leave the installed agenda open, deploy a new version,
then return to the app: the notice should appear without losing entered data.
Tap **Actualizar** after saving and confirm the notice disappears. Existing
installations need one full load of this feature before they can detect later
deployments. No service-worker caching or automatic reload was added.

## Push notifications

Barbers get a push on their phone when a client books or cancels from the public page (`packages/api/CLAUDE.md`, "Push module"). It needs a VAPID key pair, the same for every environment that shares a database:

1. Generate one: `pnpm --filter @acme/api exec web-push generate-vapid-keys`.
2. Put it in `.env` (and in Vercel for production):

   ```bash
   VAPID_PUBLIC_KEY=...
   VAPID_PRIVATE_KEY=...                       # secret
   VAPID_SUBJECT=mailto:you@example.com        # or an https URL
   ```

3. Restart `pnpm dev:local`, open **Agenda › Perfil** and click **Activar avisos**.

All three or none: without them the app runs with push off ("Los avisos todavía no están disponibles"); with only some, the server logs which are missing. Changing the key pair silently breaks every existing subscription, so barbers would have to turn notices on again. On iPhone, push only works from the app added to the home screen (iOS 16.4+).

### Client reminder (day before)

On the booking confirmation and on `/reserva/{token}`, the client can tap **Avisame antes del turno**. The browser asks for permission only after that tap; a client who blocks it gets no reminder and the button is replaced by an explanation (the browser does not let the page ask again). It uses the same VAPID keys and is hidden where the browser cannot receive push (iPhone outside the installed app).

A Vercel cron (`apps/nextjs/vercel.json`, `0 13 * * *` = 10:00 in Argentina) calls `/api/cron/booking-reminders`, which pushes every booking that starts tomorrow in the account's zone, once. A push that fails is not retried: the reminder is deleted, so the agenda tells the barber to remind by WhatsApp. The route needs `CRON_SECRET` (at least 16 characters) in Vercel: Vercel sends it as `Authorization: Bearer`, and without it the route refuses every call and logs `cron: CRON_SECRET is not set`. Try it locally with `curl -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/cron/booking-reminders`. The agenda's booking details tell the barber whether the client asked for it, so they know when to remind by WhatsApp instead.

## Error tracking (Sentry)

Server, edge and browser errors go to Sentry (`@sentry/nextjs`): `src/instrumentation.ts` and `src/instrumentation-client.ts` init it with `lib/sentry.ts`, `onRequestError` catches server components, route handlers and middleware, `app/error.tsx` reports render failures, and the tRPC route reports 5xx errors. Every event passes `lib/sentry-scrub.ts`, which keeps only the request URL without its query (no body, headers, cookies or IP), cuts the `params:` of failed queries and drops console breadcrumbs, so no client phone or name leaves the app. To find whose call failed, tRPC errors carry opaque tags instead: `trpcPath`, `accountId` (barber procedures) and `bookingId` (`booking.*` procedures); look the booking up in the database. Turn on "Prevent Storing of IP Addresses" in the Sentry project's Security & Privacy settings as a second barrier. In production the reminders cron reports to the Sentry Crons monitor `booking-reminders`, which alerts when a run fails or never arrives; local and preview runs skip the monitor, since an environment that never runs on schedule would report a missed run every day. Each failed cleanup step is reported as an error everywhere.

Without `NEXT_PUBLIC_SENTRY_DSN` Sentry is off (local default). Setup:

1. Create a Sentry account (Developer plan is free) and a Next.js project.
2. In Vercel (Production and Preview) set `NEXT_PUBLIC_SENTRY_DSN`; for readable browser stack traces also `SENTRY_ORG`, `SENTRY_PROJECT` and `SENTRY_AUTH_TOKEN` (an organization auth token), so the build uploads source maps.
3. In Sentry, keep the default "new issue" alert and add an alert on the `booking-reminders` monitor.

## Live demo

`/demo` is the public page of a demo barber and `/probar` opens that barber's real panel without signing up. Its data is reseeded every night at 04:00 (Argentina) by `/api/cron/reset-demo`.

Visitors share the demo panel, so service creation/editing/activation is disabled and visitor-entered phone numbers are masked; seeded demo contacts remain visible. The landing hero also links to "Cómo funciona" and the footer year is build-time generated.

1. In Clerk (dev instance locally, prod instance on Vercel) create a user for the demo (Dashboard -> Users -> Create user) and copy its id (`user_...`).
2. Set `DEMO_CLERK_USER_ID` to that id in `.env` (and on Vercel for production).
3. Seed it now instead of waiting for the night: `curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/reset-demo`.

Without `DEMO_CLERK_USER_ID` the demo is off: the cron does nothing and `/probar` says the demo is not available. The reset refuses to run if the `demo` link belongs to a real barber.

## Access control and /admin

Every account starts a 14-day trial with Pro limits (`account.access_until`, migration `0023`), then falls to the Free plan. Plans and limits: `docs/product/PRICING.md`. Payments are cash or transfer, outside the app; you set the access and the paid plan (Básico or Pro) by hand in `/admin`.

1. Put your Clerk user id (Clerk Dashboard -> Users) in `.env`: `ADMIN_USER_IDS="user_..."` (comma separated for more than one). Unset = `/admin` is a 404 for everyone.
2. Optional: `NEXT_PUBLIC_ACCESS_WHATSAPP="549..."`, the number the panel's banner links to (unset = `SITE.whatsapp`).
3. `pnpm dev:local`, sign in and open `/admin`: one row per account with "+30 días", "Suspender"/"Reactivar" and a date field.

To see the read-only state: "Suspender" your own test account, then open `/agenda` (red banner; saving anything answers "Tu cuenta está en solo lectura") and its public page `/{slug}` ("Agenda no disponible por el momento"). "Reactivar" undoes it. The rules and the list of what stays allowed are in `packages/api/CLAUDE.md`, "Access control". In production, set `ADMIN_USER_IDS` in Vercel too.

## Production deployment

What a new production environment needs, beyond the provider accounts above (details in the [runbook](docs/production/OPERATIONS_RUNBOOK.md)):

- A Clerk production instance: Google login only, Organizations enabled with **Membership optional** (Personal Accounts on), "Create first organization automatically" off.
- A Supabase project: `POSTGRES_URL` is the transaction pooler (port 6543).
- In Vercel: `NEXT_PUBLIC_APP_URL`, `CRON_SECRET`, the Cloudinary variables with `CLOUDINARY_FOLDER=prod`, the VAPID keys and the Sentry variables. A production build (`VERCEL_ENV=production`) fails unless `NEXT_PUBLIC_APP_URL`, `CRON_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` and `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` are set, plus `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` when `WHATSAPP_BOOKING_CODE=true` (`apps/nextjs/src/env.ts`). Previews and local builds keep them optional.
- Meta approval of the WhatsApp templates (`booking_code`, `booking_reminder_v2`) before turning on `WHATSAPP_BOOKING_CODE`.
- The live demo: a demo user in the production Clerk instance, its id as `DEMO_CLERK_USER_ID` (see "Live demo").
- GitHub secrets `VERCEL_TOKEN` (the deploy workflow waits for the Vercel build) and `BACKUP_PASSPHRASE` (daily database backup, keep a copy outside GitHub), and a ruleset on `main` requiring the `ci` check.

## Rule

Every feature merged via PR must be documented AND tested; the `pr-guard` CI job enforces it. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[AGPL-3.0-only](LICENSE) © 2026 Santiago Avilez. Third-party notices (create-t3-turbo, Plus Jakarta Sans) are in [NOTICE](NOTICE). The "Tengo Lugar" name and logo are not licensed: forks must use their own. Security reports: [SECURITY.md](SECURITY.md).
