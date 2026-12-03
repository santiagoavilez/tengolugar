# Phase 0 inventory: what exists in the checkout

Snapshot: `feat/whatsapp-cancellation-notice` at `4d216eb`, 2026-12-03. This is a source inventory, not a list of deployed features. For request and ownership boundaries, read [current architecture](../architecture/CURRENT.md). The existing [system map](../map.md) and [feature guides](../README.md) are useful navigation; their older deposit, cron and phase notes are not the authority for this revision.

## Workspace and entry points

| Surface | Role and evidence |
| --- | --- |
| Root | `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `turbo.json`: pnpm/Turbo workspace, pnpm 10.6.3, Node minimum 22.14, package scope `@acme/*`. |
| `apps/nextjs` | Next.js App Router, React 19, Tailwind and shadcn UI, Clerk, TanStack Query/tRPC, Playwright. Routes under `src/app`; PWA manifest and `public/sw.js` support offline shell and push. Application config: `package.json`, `next.config.js`, `src/env.ts` and `vercel.json`. |
| `packages/api` | tRPC v11, feature-local router/service/repository with Zod validation and Vitest. Server context and access middleware in `src/trpc.ts`. Procedure composition in `src/root.ts`. |
| `packages/db` | Drizzle/PostgreSQL schema, Zod inputs, SQL migrations and test harness. Start with `src/schema/index.ts`, `drizzle.config.ts`, `migrations/README.md` and package guidance. |
| `packages/ui`, `tooling/*`, `scripts/pr-guard` | Shared shadcn primitives; ESLint, Prettier, Tailwind, TypeScript and CI setup workspace tooling; guard requires both documentation and tests with production-source PR changes. |

## Routes and handlers

Paths are relative to `apps/nextjs/src/app`; `middleware.ts` protects by default. `lib/public-routes.ts` handles slug/token rules beyond the static allow-list.

| Surface | Routes | Boundary |
| --- | --- | --- |
| Visitor/customer | `/`, `/[slug]`, `/reserva/[token]`, `/empezar`, `/probar`, `/offline`, `/terminos`, `/privacidad`, `/sign-in/[[...sign-in]]` | Directory/profile info is public. A reservation URL is a bearer credential, not an identity session. |
| Private panel | `/agenda` plus `ajustes`, `ayuda`, `clientes`, `compartir`, `fotos`, `horarios`, `notificaciones`, `pagina`, `perfil`, `sena`, `servicios`; share renders at `/agenda/compartir/{estado,poster}` | Clerk session; procedure-level account and professional authorization. |
| Product admin | `/admin` | Product operator allow-list, distinct from a shop role. |
| API | `/api/trpc/[trpc]`; `/api/version`; `/api/og` and `/api/og/[slug]` | tRPC delegates authorization per procedure; public version/social endpoints are not privileged. |
| Files | `POST /api/deposit-proof`; `GET /api/deposit-proof/client`; `GET /api/deposit-proof/[bookingId]` | Upload and customer download use booking token and limits; professional download needs session, ownership and current receipt revision. |
| Scheduled | Four `/api/cron/*` GET handlers below | No Clerk session; route checks cron bearer secret. No provider/payment webhook handler found in the checked-out route inventory. |

## API and data

| System area | Registered routers in `appRouter` | Supporting modules / tables |
| --- | --- | --- |
| Identity/access | `account`, `admin`, `demo` | `signup-phone`, `phone-verification`; account (individual/shop), professional, trial phone, signup and booking code/proof rows. Admin changes access/expiry; demo resets its own data. |
| Supply | `service`, `schedule`, `gallery` | `availability/domain` slot engine; service, weekly schedule, schedule exception, professional photo and queued photo deletion. |
| Appointment | `publicBooking`, `booking`, `deposit`, `clients` | Booking owns tenant/professional, service and price/location snapshots, token, hold deadline, deposit proof and attendance fields; client notes keyed by canonical client key, not a standalone customer table. `rate-limit` counters are shared by rule and identifier. |
| Communications | `bookingReminder`, `notification`, `push`, `waitlist` | Booking-reminder device, professional push subscription, notification, waitlist entry/notice and WhatsApp message tracking. `photo-deletion` exports job functions, not a standalone public router. |
| Infrastructure | `health` | Health slice/reference implementation; inspect separately from provider or uptime monitoring. |

`packages/db/migrations` contains 0000–0033. 0001 supplies the GiST exclusion constraint; 0018 adds booking price snapshot storage; 0023–0024 add access and signup verification; 0025–0031 add deposit notifications/lifecycle/settings and booked transfer terms; 0032–0033 add cancellation notice fields and WhatsApp message tracking. `packages/db/src/schema/{account,catalog,booking,schedule,whatsapp-message}.ts` are current definitions. Older diagrams omit newer booking fields and the WhatsApp message table. Account and professional IDs are internally generated; Clerk references are separate. Global `trial_phone` and `rate_limit`, and pre-account signup verification rows, are deliberate exceptions to tenant columns.

## External providers and environment

Names only. Source: `apps/nextjs/src/env.ts`, `.env.example`, provider composition under `packages/api/src/lib`, workflow references under `.github/workflows`. A name in code does not prove a value exists or permissions are correct. Some operational names are documented outside the root template.

| Provider | Integration evidence | Configuration names |
| --- | --- | --- |
| Supabase PostgreSQL | Drizzle client/migrations in `packages/db`; deploy/backup workflows use database connection secrets. Docker Compose supplies separate development/test PostgreSQL configurations. | `POSTGRES_URL`, `TEST_DATABASE_URL`, `SUPABASE_MIGRATIONS_URL`, `BACKUP_PASSPHRASE` |
| Clerk | Middleware and tRPC context, backend user lookup, demo sign-in ticket; E2E development-account guard. | `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `ADMIN_USER_IDS`, `DEMO_CLERK_USER_ID`, `E2E_CLERK_USER_ID` |
| Cloudinary | `cloudinary-photos.ts` signs avatar/gallery uploads; `cloudinary-deposit-proofs.ts` handles private receipts separately, routed through app downloads. | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_FOLDER`, `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME` |
| Google Maps | `apps/nextjs/src/lib/maps/google-maps.ts` and [setup](../google-maps-setup.md), for optional location/geocoding. | `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` |
| Meta WhatsApp Cloud API | `whatsapp-code-sender.ts`, `whatsapp-reminder-sender.ts` and cancellation sender; `whatsapp-message` records attempts/estimated costs. Some actions link manually to WhatsApp. No inbound webhook or delivery receipt flow was found on this branch. | `WHATSAPP_BOOKING_CODE`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `NEXT_PUBLIC_ACCESS_WHATSAPP` |
| Web Push | `vapid-config.ts` and `web-push-sender.ts` for professional notifications, appointment/deposit notices and waitlist push. | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |
| Vercel | Deployment, cron, Web Analytics/Speed Insights via `_components/vercel-insights.tsx`; `lib/analytics-url.ts` masks the booking-token route. | `NEXT_PUBLIC_APP_URL`, `CRON_SECRET`, `VERCEL`, `VERCEL_URL`, `VERCEL_ENV`, `VERCEL_DEPLOYMENT_ID`, `NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID`, `NEXT_PUBLIC_VERCEL_ENV`, `VERCEL_DEPLOY_HOOK_URL`, `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_TEAM_ID` |
| Sentry | `instrumentation.ts`, `instrumentation-client.ts`, `lib/sentry.ts`, `lib/sentry-scrub.ts`; event scrubbing exists but URL and bearer-token handling need independent review. No Clarity runtime integration found. | `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` |
| Payments | Manual transfer instructions and receipts are implemented; no Mercado Pago OAuth, checkout, refund, reconciliation or webhook in this checkout. | No Mercado Pago names verified. |
| Build/test switches | Runtime/test behavior and CI configuration. | `NODE_ENV`, `PORT`, `CI`, `TEST_SHIFT_DAYS`, `TURBO_TEAM`, `TURBO_TOKEN`, `GITHUB_BASE_REF` (PR guard) |

## Schedules and delivery

| Source | Configured behavior (not verified live) |
| --- | --- |
| `apps/nextjs/vercel.json` → `api/cron/deposit-holds` | Every minute: release expired unpaid holds and process near-expiry push work. |
| Same → `api/cron/prune-deposit-proofs` | 06:00 UTC daily: bounded remote receipt cleanup, orphan search and reference clearing. Does not delete whole bookings. |
| Same → `api/cron/reset-demo` | 07:00 UTC daily: refresh shared demo seed. |
| Same → `api/cron/booking-reminders` | 13:00 UTC daily: purge old counters, claim/send due next-day reminders, expire waitlist and retry photo deletions. |
| `.github/workflows/ci.yml`, `time-travel.yml` | Main-focused CI uses PostgreSQL test service; shifted-clock runs exercise date-sensitive code. Baseline results are not inferred from workflow definitions. |
| `.github/workflows/deploy.yml`, `apps/nextjs/vercel.json` | Git auto-deploys disabled for main. Independent main-push/manual workflow applies migrations before triggering Vercel and polls deployment state. Branch controls, active deployment and pricing/availability of configured cron cadence remain unverified. |
| `.github/workflows/db-backup.yml` | Configured daily dump, isolated restore check, encryption and artifact retention. No operational or recovery proof collected this pass. See [runbook](../production/OPERATIONS_RUNBOOK.md). |

## Reproduce the inventory without starting anything

```sh
git ls-files '*package.json' 'apps/nextjs/src/app/**' 'packages/api/src/modules/*/*.router.ts' 'packages/db/migrations/*.sql' '.github/workflows/*'
git grep -n 'createTRPCRouter' -- packages/api/src/root.ts
git grep -il 'mercado.*pago\|webhook' -- apps/nextjs/src packages/api/src
```

No installation, live account inspection, DB query, test or command from [Validation](VALIDATION.md) was executed. Package manifests and the lockfile were used for mapping, not a dependency advisory or license clearance.
