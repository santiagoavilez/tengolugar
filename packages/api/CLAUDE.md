# packages/api

tRPC v11 backend as a modular monolith (vertical slice + service layer). Consumed by `apps/nextjs`.

Code principles (SOLID, KISS, YAGNI, DRY): see the root `CLAUDE.md`, section "Code principles".

## Structure

```
src/
  trpc.ts                 # context (Clerk auth + db + visitor ip), publicProcedure, protectedProcedure, professionalProcedure, orgProcedure(capability)
  root.ts                 # appRouter: one entry per module
  index.ts                # public exports (appRouter, createCaller, types)
  auth/capabilities.ts    # pure role policy: ORG_CAPABILITIES + hasCapability(role, capability)
  modules/<domain>/
    <domain>.router.ts    # thin; wires deps at top level
    <domain>.service.ts   # factory with DI; all business logic
    <domain>.repository.ts# Drizzle queries only (optional when the module has no persistence)
    __tests__/
```

`modules/availability/` holds the pure slot engine (`domain/`, see its README); Phase 2 adds service/repository/router around it.

`modules/account/` (onboarding, `me`, profile and account settings of the signed-in individual barber), `modules/service/` (the barber's own services), `modules/schedule/` (weekly schedule and exceptions) and `modules/booking/` (the day agenda: list, manual appointment, block, cancel) are the persistence examples; `modules/health/` is the minimal one with no repository.

## Commands

```bash
pnpm --filter @acme/api test
pnpm --filter @acme/api typecheck
pnpm --filter @acme/api build
```

## Conventions

- Router: validate input with a shared Zod schema, call the service, return. No logic.
- Service: `createXService({ repository, ...ports })`. Receives everything through its factory; never imports `db`. Throws `TRPCError` with Spanish, user-facing messages.
- Repository: `createXRepository(db)`, Drizzle only. EVERY query is filtered by `accountId`, resolved server-side from the Clerk session, never from input.
- Authorization: shop-account procedures are gated with `orgProcedure("<capability>")` (unused until shop accounts exist; individual barbers need no roles). Add capabilities in `auth/capabilities.ts`; never inspect roles inside a procedure.
- Cross-module calls go through ports (interfaces owned by the consumer), not imports of another module's internals.
- Clerk ids vs DB ids: `ctx.auth.userId` / `orgId` are Clerk ids. Resolve to DB ids before comparing with FK columns.
- Contexts are typed explicitly (`TRPCContext`) so declaration emit stays portable.

## How to test

- Strict TDD: write the failing test first.
- Service test: `createTestService()` builds the service with `vi.fn()` dependencies; `vi.resetAllMocks()` in `beforeEach`.
- Router test: `vi.hoisted` mock of the service, mock `@acme/db/client` and `@clerk/nextjs/server`, call through `createCallerFactory`; `vi.clearAllMocks()` in `beforeEach`.
- Capabilities: every capability x role combination is asserted in `auth/__tests__/capabilities.test.ts`; adding a capability fails that test until the expected table is updated.

## Do NOT

- Put Drizzle in services or logic in routers.
- Query without an `accountId` filter.
- Define Zod schemas inline in routers.
- Use `as any` in production code.
- Import from `../fulbito` (copy and adapt instead, ADR 0005).

## Individual barber API (ADR 0003)

- `professionalProcedure` = `protectedProcedure` + a resolver that maps `ctx.auth.userId` to the individual `Account` (`ownerClerkUserId`) and its professional, adding `ctx.accountId` and `ctx.professionalId`. Not onboarded: `PRECONDITION_FAILED` ("Todavía no creaste tu cuenta"). `createProfessionalProcedure(resolve)` takes the resolver so the middleware is unit-tested without a DB.
- Tenant-scoping rule: `accountId` and `professionalId` always come from `ctx`, never from input (Zod strips unknown keys; routers pass only ctx ids). Every barber-owned repository query filters by BOTH. Another barber's row is "not found" (`NOT_FOUND`), never "forbidden".
- `account.me` / `account.onboard` use `protectedProcedure` (no account exists yet). Onboarding creates account + professional in one transaction; unique violations (`lib/pg-errors.ts`, constraint name) become `CONFLICT`.
- Onboarding input (`OnboardSchema`): name, slug, WhatsApp (required, normalized to the `wa.me` form `549` + 10 digits by `normalizeArgentineWhatsapp`), street address, city and province (required), shop name and bio (optional), `photoPublicId` (required). There is no timezone: the DB default `America/Argentina/Buenos_Aires` applies. Reserved slugs (`RESERVED_SLUGS`, exported by `@acme/db`) are rejected with `BAD_REQUEST`.
- Locality: `Account.city` and `province` are nullable for existing profiles; onboarding and `editProfile` require both. Province is one of `ARGENTINA_PROVINCES` (24 jurisdiction names); city is trimmed free text (1–120 characters). Argentina is fixed, never stored. `me` and `publicBooking.profile` expose locality. Existing profiles keep their original map query until both fields are filled, and must fill them on the next profile save. Booking location snapshots and `/reserva/{token}` are unchanged.
- `account.checkSlug({ slug })` -> `{ available, reason?: "invalid" | "reserved" | "taken" }`; format and reserved words never hit the DB, uniqueness is global across accounts.
- Photos: `lib/photo-upload.ts` is the Cloudinary adapter behind the service's `photos` port. `account.signPhotoUpload` (mutation) returns signed params (SHA-1 over sorted params + secret, `allowed_formats` image-only, `asset_folder` = the user's prefix so dynamic-folder accounts file the asset there) for a public id `{CLOUDINARY_FOLDER}/professionals/{clerkUserId}/{kind}/{random}` (`kind` = `avatar` for the profile photo, `gallery` for gallery photos: one Media Library folder per kind; the env-wired adapter is `lib/cloudinary-photos.ts`, shared by the account and gallery routers); `account.onboard` rejects any `photoPublicId` outside the caller's prefix. Env (`CLOUDINARY_*`) is read in `account.router.ts` and fails lazily with a clear message when missing. The 5 MB cap is client-side only.
- The slug is NOT editable after onboarding (`UpdateProfileSchema` omits it): a change would break shared `/{slug}` links. Changing shop = `account.updateSettings` with a new `locationName`/`locationAddress`.

## Integration tests

Repository tests against real Postgres live in `src/modules/<domain>/__tests__/*.integration.test.ts`, excluded from `pnpm test`. They use the harness from `@acme/db/testing` (`testDb`, `setupTestDb`, `truncateAll`, `seed*`). Run `pnpm db:test:up && pnpm test:integration && pnpm db:test:down` from the root (db suite, then api suite, sequentially: they share one database). Cast the harness db with `as unknown as Parameters<typeof createXRepository>[0]`.

Coverage: every repository (account, service, schedule, booking) has a case per scoping condition: another account's rows, another barber's rows in the same account, and the mismatched "account A + barber B" pair. `replaceWeekly` atomicity is tested by forcing a CHECK failure mid-transaction. Add a case whenever a repository method is added, and mutation-check it (drop one `accountId`/`professionalId` condition, expect a red test).

## Schedule module

- `schedule.getWeekly` / `setWeekly({ rows })` / `listExceptions({ from, to })` / `createException` / `deleteException({ id })`, all `professionalProcedure`, own data only.
- `setWeekly` replaces the whole week in ONE transaction (delete + insert), so a failing row keeps the previous week. Rows on the same day must not overlap (`BAD_REQUEST`); touching rows (09:00-13:00 + 13:00-18:00) are adjacent and allowed. An empty `rows` clears the week.
- `listExceptions` returns exceptions overlapping the half-open range `[from, to)`. Another barber's exception id on `deleteException` is `NOT_FOUND`.

## Booking module (day agenda, slice 3)

All `professionalProcedure`; every query filtered by `accountId` AND `professionalId` from ctx. Slices 4 (public booking) and 5 (deposits) reuse `insertBooking` and the conflict mapping.

- `booking.day({ date: "YYYY-MM-DD" })` -> `{ timezone, date, openRanges, exceptions, bookings, summary }`. The date is a LOCAL day of the account zone; the window `[00:00, next 00:00)` is built with `@date-fns/tz` (23 h / 25 h on DST days). `openRanges` = the weekday shifts as instants minus exceptions (half-open, a break splits a shift). `bookings` = not cancelled and not an EXPIRED `pending_deposit` hold (a dead row until the next insert cancels it), explicit public shape (never `accessToken` or deposit fields), with `service: { id, name, durationMin, price } | null`. `summary` = `{ clients, expected, collected }` over the appointments that START that day: `clients` and `expected` (sum of prices) leave out no-shows, `collected` sums the attended (`completed`) ones.
- `booking.incomeSummary({ from, to })` (local days of the account zone, `AttendanceStatsSchema`, at most a year) -> the same `{ clients, expected, collected }` over the appointments starting in the range (`listAttendance` rows). One rule (`summarize` in the service) serves the day and the range.
- Booked price: `booking.price` (migration `0018_booking_price`, nullable) stores the service's price when the appointment is created (manual appointment and public booking); a reschedule keeps the price the client booked at. Every income figure (day `summary`, attendance `lostAmount`) reads `booking.price`, falling back to the service's current price for blocks and for bookings made before the column existed, so a later price change never rewrites past days.
- `booking.createBlock({ startsAt, endsAt, note? })` -> `kind=block, status=confirmed, serviceId=null`. `note` is the `booking.note` column (migration 0003).
- `booking.createAppointment({ serviceId, startsAt, clientName, clientPhone? })` -> manual appointment: `kind=appointment, status=confirmed`, `endsAt = startsAt + service.durationMin`, location snapshot from the account (ADR 0003), `createdBy` = Clerk user id, no hold, no deposit. The service must be the barber's own (`NOT_FOUND` otherwise) and active (`BAD_REQUEST`).
- `booking.cancel({ id })` -> `status=cancelled, cancelledBy=professional, cancelledAt=now`. Returns `{ id, status }` only. Cancelling an already cancelled booking is a no-op; `completed` / `no_show` are refused (`BAD_REQUEST`); not the caller's = `NOT_FOUND`. The UPDATE is guarded by `status in (confirmed, pending_deposit)`; when it loses a race the service re-reads and answers by the current status. `createBlock` / `createAppointment` return the same explicit shape as a `day` booking, never the raw row.
- Creating OUTSIDE the open hours is allowed on purpose (the barber may squeeze someone in); only a real overlap is refused. The UI warns softly.
- Overlap: Postgres decides (`booking_no_overlap`, ADR 0004). SQLSTATE 23P01, detected by `exclusionViolation` in `lib/pg-errors.ts`, becomes `CONFLICT` "Ese horario ya está ocupado". No select-then-insert pre-check.
- `insertBooking` runs in ONE transaction: it first cancels this barber's EXPIRED `pending_deposit` holds that overlap the new range (they would block in Postgres), then inserts; a 23P01 rolls both back. No cron.
- The service takes `now` as a dependency (default `new Date()`), so hold expiry is testable.

## Clients module (client record)

- `booking.clients` now includes `key`: phone digits, or `name:` + lower-trimmed name when there are no phone digits. The same SQL expression groups the list and filters history. Search stays client-side on the existing list.
- `clients.record({ clientKey })` returns `{ timezone, client: { name, phone } | null, note, visits }`; visits are appointments only (cancelled included), newest first, with service name, status and `coalesce(booking.price, service.price)`. Unknown or another barber's key returns `client: null`, an empty note and no visits.
- `clients.saveNote({ clientKey, note })` explicitly saves at most 1000 characters; an empty note deletes it. Unknown/foreign keys are `NOT_FOUND`. Notes use `client_note`, unique per `(professionalId, clientKey)` with the composite barber FK; updates preserve creation time.
- Both procedures use `professionalProcedure`; every read, delete and conflict-update filters by `accountId` AND `professionalId` from context. Shared input schemas live in `@acme/db`. The clients service consumes `ClientRecordsPort`; booking owns its identity/history implementation and router wiring.
- Demo agenda notes remain writable and are deleted by reset. `visiblePhone` masks visitor phones; masked phone identities use an opaque `demo:` transport alias, resolved only within the caller's scope. Only canonical keys are persisted; neither the raw key nor unmasked phone is returned in a demo record.

## Public booking module (slice 4)

The first UNAUTHENTICATED surface: queries use `publicProcedure`, mutations use `rateLimitedProcedure`, and no session is required. The slug selects the barber, the booking `accessToken` selects a booking, and the phone proof authorizes creation; the service resolves `accountId` / `professionalId` server-side. Slice 5 (deposit) plugs into `initialState()` in the service (the single place that decides the initial status).

- `publicBooking.profile({ slug })` -> explicit public shape only: name, slug, photoPublicId, bio, whatsapp (meant for clients), location name/address, timezone, active services `{ id, name, durationMin, price }`, the week's `hours` (`{ dayOfWeek, startMinute, endMinute }[]`, repository `listWeek`) and `status` (`{ open: true, closesAt } | { open: false, opensAt: Date | null }`) from the pure `openStatus` in `availability/domain` (weekly shifts minus the exceptions of the next 8 days, touching shifts merged, next opening within 7 days, injected `now`). No ids of the account/barber, no settings. Unknown or inactive barber = `NOT_FOUND` "No encontramos a este barbero".
- `publicBooking.slots({ slug, serviceId, date })` -> `{ timezone, date, slots: [{ startsAt, endsAt }] }` from `computeProfessionalSlots` (the pure engine, not re-implemented), fed with the weekday shifts, exceptions, non-cancelled bookings (live holds block, expired ones do not), `minLeadMinutes`, `slotStepMin`, the service duration and `now`. The date must be between today and today + 60 days in the ACCOUNT zone (`BAD_REQUEST`). An unknown, foreign or inactive service is `NOT_FOUND` (same answer for all three).
- `publicBooking.create({ slug, serviceId, startsAt, clientName, clientPhone, proofToken })` -> `{ accessToken, startsAt, endsAt, serviceName }`. A valid account/phone proof is required first (see "WhatsApp booking verification"). The server RE-VALIDATES that `startsAt` is one of the engine's free starts right now (`CONFLICT` "Ese horario ya no está disponible. Elegí otro." otherwise; the client's slot list is never trusted). Inserts `kind=appointment`, `status=confirmed` (via `initialState()`), location snapshot, `createdBy = null` (null = created by the client from the public page; staff rows carry the Clerk user id), `accessToken = randomBytes(32).toString("base64url")` (43 chars, unique column). Expired holds are cancelled in the same transaction before the insert (reuses the booking repository's `insertBooking`); 23P01 -> `CONFLICT` "Ese horario se acaba de ocupar. Elegí otro.".
- Phone: required, normalized by `normalizeArgentineWhatsapp` in the schema (`549` + 10 digits, same rule as onboarding), so the stored value is comparable.
- Anti-abuse without infrastructure: a phone with 2 or more FUTURE active bookings (confirmed, or a live deposit hold) with the same barber is refused (`BAD_REQUEST` "Ya tenés turnos reservados con este barbero"). The count and the insert run in one transaction serialized per (barber, phone) with `pg_advisory_xact_lock`, so parallel requests cannot overshoot. On top of it, `create` and `cancel` are limited per IP (see "Rate limit module").
- `publicBooking.get({ token })` -> the public view of THAT booking only: status, times, clientName, location snapshot, timezone, service `{ name, durationMin, price }`, barber `{ name, slug, photoPublicId, whatsapp }`, `isUpcoming` (active and not started: the booking still happens), `canCancel` / `canReschedule` (upcoming AND outside the barber's cancellation window) and `cancellationWindowHours`. Gate "still happens" UI on `isUpcoming`, never on `canCancel`, or a booking inside the window looks gone. Never the token, the phone, ids or deposit fields. Unknown token (or a block, which has no token) = `NOT_FOUND`.
- `publicBooking.cancel({ token })` -> `status=cancelled, cancelledBy=client, cancelledAt=now`, returns the new view. Cutoff: the account's `cancellationWindowHours` (0 = until the appointment STARTS, the default); inside it the answer is `BAD_REQUEST` "Podés cancelar o reprogramar hasta N h antes del turno. El plazo ya pasó; escribile al barbero." The UPDATE re-checks the cutoff, account and barber. The barber's own `booking.cancel` is never limited; `professional.minLeadMinutes` only limits new bookings. Already cancelled = no-op returning the view; started, `completed`, `no_show` = `BAD_REQUEST` "Este turno ya no se puede cancelar". The update is guarded by `status in (confirmed, pending_deposit)`, so a concurrent change loses cleanly; when it does, the booking is re-read and a concurrent cancel is returned as the cancelled view (idempotent), anything else is the refusal.
- `publicBooking.rescheduleSlots({ token, date })` (query) -> the free starts of the SAME service and barber, the booking's own time counted as free. `publicBooking.reschedule({ token, startsAt })` (`rateLimitedProcedure(RATE_LIMITS.bookingCancel)`): same window rule as cancel; the start is re-validated against the engine. `replaceBooking` runs in ONE transaction (reusing `insertBooking`): it cancels the old row (`cancelledBy=client`, token released) under the per-phone advisory lock, inserts the new one with the SAME token, and moves the client's `booking_reminder` to it. It bypasses the 2-per-phone cap on purpose (the count does not grow). 23P01 -> `CONFLICT` "Ese horario se acaba de ocupar. Elegí otro."; a concurrent change of the old row (`BookingChangedError`) -> `CONFLICT`. After commit: ONE notice to the barber (`booking_rescheduled`, "Turno reprogramado", "{client} · {service} · {old} → {new}", url on the new day), `waitlist.onBooked`, and `onSlotFreed` for the old time only when the new booking does not overlap it (no other booking can, by the exclusion constraint, so a non-overlapping old range is really free). Picking the current start is a no-op.
- Repository: `createPublicBookingRepository(db)` composes the booking repository (`listWeekly`, `listExceptions`, `listBookings`, `findService` are reused, not copied) and adds `findProfile` (active barber by slug), `listActiveServices`, `insertWithPhoneLimit` (`insertBooking` with a serialized count guard), `findByToken`, `markCancelledByClient`.

## Gallery module (public page photos, `odd/tasks/public-page-redesign.md`)

- `gallery.list` (`professionalProcedure`, newest first `{ id, publicId }`), `gallery.signUpload`, `gallery.add({ publicId })`, `gallery.remove({ id })` (all three `nonDemoProfessionalProcedure`). Ids from context only; table `professional_photo` (migration `0015_professional_photo`), composite barber FK.
- `add` accepts only a public id under the caller's `.../{clerkUserId}/gallery/` folder (`BAD_REQUEST` "La foto no es válida, subila de nuevo") and at most `MAX_GALLERY_PHOTOS` (12; `BAD_REQUEST` "Llegaste al máximo de 12 fotos. Borrá una para subir otra."). A public id is stored once (unique index `professional_photo_public_id_key`); a retried add is `BAD_REQUEST` "Esa foto ya está en tu galería", so removing one row never destroys a file another row still shows. Count-then-insert is not serialized: two parallel uploads can reach 13 (accepted, `shortcut:` comment).
- `remove` deletes the row and, in the same transaction, queues its file in `photo_deletion` (only inside the caller's prefix), then deletes the file; a failed destroy leaves it queued for the cron (see "Photo deletion module"). Another barber's id = `NOT_FOUND` "No encontramos esa foto".
- `publicBooking.profile` returns `photos` (public ids, newest first) through the public-booking repository's `listPhotos` (the gallery repository's `list`, composed like the booking repository).
- The demo reset deletes `professional_photo` rows with the other children.

## Photo deletion module (no orphaned files)

Dropping the last reference to a Cloudinary file always leaves a record of the file until it is really gone. `photo_deletion` (migration `0016_photo_deletion`, `publicId` primary key, `accountId` FK) is the queue for every photo kind:

- The repository that drops a reference queues the file in the SAME transaction: `gallery.remove` and `account.replacePhoto` (the replaced avatar, unless it is the new one). Both take `ownPrefix` and queue only files under the caller's folder: a seeded or shared asset is never ours to destroy. They return `queued`.
- Then the service calls `deletions.flush(publicId)` (`PhotoDeletionsPort` in `lib/photo-upload.ts`, wired once in `photo-deletion.router.ts`): destroy, then clear the row. It never throws; a failure is logged and the file stays queued, so the user's action still succeeds.
- `retryPhotoDeletions()` (exported by `@acme/api`) runs last in the daily `booking-reminders` cron: up to 20 files, oldest first, stopping at the first failure (storage down). Destroy treats "not found" as done, so a retry is idempotent. Reported as `photosDeleted` (`null` when it throws).
- A new photo kind reuses this: queue in the transaction that drops the reference, flush after commit. Never call `photos.destroy` directly from a module.
- Not covered: files uploaded and never attached (an abandoned form); that needs a sweep against the Cloudinary folder.

## WhatsApp booking verification (ADR 0006 launch item 6)

- `publicBooking.requestCode({ slug, clientPhone })` and `verifyCode({ slug, clientPhone, code })` are anonymous mutations. Shared schemas normalize the Argentine phone; the public-booking service resolves the account from the active barber's slug. No account id comes from the browser.
- `modules/phone-verification/` owns the verification service and query-only repository. `WhatsAppCodeSender` is its consumer-owned sender port; `lib/whatsapp-code-sender.ts` calls Meta Graph v25.0 with the `booking_code` authentication template (`es_AR`, body code and URL-button code). The router wires it through the public-booking service's `PhoneVerificationPort`.
- Six-digit random codes are stored as salted scrypt hashes, expire ten minutes after reservation, allow five wrong attempts, and are replaced by the next successfully sent code. Successful verification consumes the code once and issues a random 32-byte proof, stored as SHA-256 with account + phone and a ninety-day expiry. Proofs are reusable, never stored in cookies, and sent as `publicBooking.create.proofToken`.
- Code/proof reads and mutations filter by account + phone. The sole cross-account exception is `countRequests`, which returns only an aggregate count for the phone, never another account's row. A transaction-scoped advisory lock keyed by phone (not account) serializes reservations, wrong attempts and consumption across barbers. Refusals after a wrong attempt are thrown only AFTER commit, so the counter cannot roll back.
- Sending has three stages: transaction 1 checks the global budget and reserves a hashed code without invalidating earlier rows; Meta HTTP runs outside any transaction/lock with a ten-second AbortSignal; transaction 2 retires only the earlier unused row IDs captured by transaction 1, still scoped to account + phone. Out-of-order completions cannot retire newer reservations. On a confirmed sender failure (non-2xx from Meta, missing production credentials), a separate transaction deletes only that reservation, preserving the last delivered code and restoring its budget slot. An unconfirmed delivery (timeout, abort or a network error, raised as `DeliveryUnconfirmedError`) may still have reached the client, since aborting a request does not unsend it: the reservation is kept, counts toward the budget, earlier codes are not retired, and `requestCode` succeeds so the client can type the code or ask for another.
- Provider success followed by finalization storage failure propagates the storage error but keeps the committed, delivered reservation counted and available for verification; earlier rows may remain unretired. No automatic resend occurs. A crash or failed cleanup can leave a reservation counted until its rolling hour ends; never delete a delivered row merely because finalization failed. Tests explicitly cover this non-atomic provider/storage window; no distributed delivery guarantee is claimed.
- Paid-message limits: `bookingCodeRequest` allows ten requests per IP per fixed hour; one phone gets at most three codes per rolling hour across ALL accounts. Pending reservations count too, so concurrent barbers cannot overspend; successfully cleaned-up failures do not count. `bookingCodeVerify` allows thirty attempts per IP per fixed hour, in addition to the five-attempt code cap.
- `create` refuses absent, expired, foreign-phone or foreign-account proofs with Spanish `PRECONDITION_FAILED` BEFORE availability reads or insertion. The existing cap of two upcoming bookings and overlap constraint remain unchanged. Only the server-resolved demo user skips verification and paid sends.
- The code is a feature flag: `publicBooking` requires it only when `WHATSAPP_BOOKING_CODE=true` (read once in the router as `requirePhoneCode`); `profile.phoneCodeRequired` tells the page. Demo accounts never need it.
- Set both `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` in production. Without either in development/test, the code is printed to the server console; production fails closed. Sender failures emit exactly one server line with HTTP status, missing credentials, abort/timeout, or a generic network reason, and only the last three phone digits. Failure logs never include the code, access token, raw provider error or response body. Non-2xx sender errors include their HTTP status. Expired verification rows are retained for now; add tenant-scoped cleanup when volume warrants it.
- Migration generation and all executable checks belong to the parent for this change: **parent: run pnpm db:generate** before integration tests or deployment. The new Drizzle tables alone do not migrate a database.
- Parent completed migration `0020_phone_verification` and added both WhatsApp env names to root `turbo.json` `globalEnv` (feature log L8-L9). All T4 execution and RED/GREEN verification remain parent-owned.

## Rate limit module (abuse limits, ADR 0006 launch item 2)

Per-IP limits on every public MUTATION, counted in Postgres (`rate_limit`, fixed one-hour windows). A router uses `rateLimitedProcedure(RATE_LIMITS.<rule>)` (`rate-limit.procedure.ts`) instead of `publicProcedure`; over the limit the answer is `TOO_MANY_REQUESTS` "Demasiados intentos. Probá de nuevo más tarde." and the service is never reached.

- **Rules** (`RATE_LIMITS` in `rate-limit.service.ts`, hits per IP per hour): `bookingCreate` 5, `bookingCodeRequest` 10, `bookingCodeVerify` 30, `bookingCancel` 20, `waitlistJoin` 20, `reminderDevice` 30 (subscribe and unsubscribe share it), `demoSession` 20. Booking creation is tighter because a real client rarely books more than once or twice an hour. Other rules stay generous because mobile carriers put many clients behind one address. Public queries are not limited (counting them would write on every read).
- **IP:** `ctx.ip` comes from the first `x-forwarded-for` address (`clientIp`), which Vercel overwrites with the real client, so a visitor cannot forge it there. `createTRPCClerkContext(headers)` receives the request headers from the route handler; server-side callers pass none (`ip = null`). A request without an IP is counted under one shared key (`<rule>:unknown`), never let through.
- **Counting:** one `INSERT ... ON CONFLICT DO UPDATE SET count = count + 1 RETURNING count` per call, atomic under concurrency (pinned by the integration test). A fixed window allows up to twice the limit across a window change; accepted.
- **Failure:** if the counter cannot be written the request fails closed with `SERVICE_UNAVAILABLE` "No pudimos procesar el pedido. Probá de nuevo en un momento." and the error is logged ("rate limit unavailable"): a broken counter must not become a way around the limits. This makes the `rate_limit` table a dependency of every public mutation; `deploy.yml` applies migrations before the deploy and stops if they cannot run, including when `SUPABASE_MIGRATIONS_URL` is unset.
- **Purge:** `purgeRateLimits()` (exported by `@acme/api`) deletes windows older than a day; it runs first in the daily `booking-reminders` cron with a 5 s budget. A failure or timeout is logged and reported as `rateLimitsPurged: null`; reminders run normally. The timeout stops waiting, not the database operation.
- The service depends on a two-method `RateLimitRepository` port (`hit`, `deleteBefore`), so the store can be swapped (for example Upstash) without touching routers.
- A new public mutation must use `rateLimitedProcedure` with its own rule.

## Push module (barber notifications)

Web push to the barber's devices, adapted from Fulbbo's notification module (ADR 0005). `push.publicKey` (the VAPID public key, or `null` when push is off), `push.subscribe` and `push.unsubscribe` are `professionalProcedure`; the device belongs to the barber from context, never from input.

- **Config:** `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` (`mailto:` or https), all three or none (`lib/vapid-config.ts`; only some set logs which are missing). Without them the feature is off: no hardcoded fallback key, `subscribe` answers `PRECONDITION_FAILED`, and nothing is sent. The browser gets the public key from `push.publicKey`, so there is one source of truth (no `NEXT_PUBLIC_` copy to drift).
- **Rows:** `push_subscription`, scoped by account + barber, `endpoint` globally unique. Subscribing again from the same browser moves the row to the signed-in barber only when the keys match (the same browser), so knowing an endpoint URL is not enough to take a device over (a refused move is logged and answers `CONFLICT`, never a silent success); turning off and the 404/410 cleanup only touch the barber's own rows.
- **Endpoints:** `PushSubscribeSchema` only accepts the browser push services (FCM, Mozilla, Apple, Windows). The server POSTs to the endpoint, so any other host would be a server-side request to a host a user chose.
- **Sending:** `notifyBarber(accountId, professionalId, { title, body, url })` sends to every active device in parallel, each bounded by a 3 s timeout (`lib/web-push-sender.ts`; web-push cannot cancel, so a slow push service is abandoned, not awaited). It never throws: every failed send is logged with its cause (status or timeout, so a wrong VAPID key shows up), and a device the push service dropped (404/410) is deactivated.
- **Events:** public booking calls it after a client books ("Nuevo turno") and after a client cancels ("Turno cancelado"), only once the row is committed. A failing notice never fails the booking, and the visitor waits at most `notifyTimeoutMs` (3.5 s, device lookup included) for it. It is awaited rather than fire-and-forget because a serverless runtime may stop work that outlives the response. The `url` opens the agenda on that day (`/agenda?fecha=YYYY-MM-DD`). The barber's own actions in the panel do not notify.

## Booking reminder module (client's day-before push)

`bookingReminder.publicKey`, `.status({ token })`, `.subscribe({ token, endpoint, p256dh, auth })` and `.unsubscribe({ token })` are `publicProcedure`: the booking token is the only key, as in public booking. Same VAPID keys and sender as the push module.

- **Rows:** `booking_reminder`, one per booking (`booking_id` unique, ON DELETE CASCADE). Subscribing again replaces the device and keeps `sent_at`. Unknown token (or a block) = `NOT_FOUND`; a cancelled, finished or started booking = `BAD_REQUEST` "Este turno ya no admite recordatorios"; push off = `PRECONDITION_FAILED`. Unsubscribe deletes the row only: the browser subscription is shared with other bookings and the barber's notices on that device.
- **Sending:** `sendDueReminders()` (exported by `@acme/api`, called by the cron route `apps/nextjs/src/app/api/cron/booking-reminders`) lists unsent reminders of active bookings in the next 48 h and keeps those whose LOCAL date (account zone) is tomorrow. Each one is CLAIMED before its push (`UPDATE ... SET sent_at WHERE sent_at IS NULL RETURNING`), so overlapping runs (Vercel can deliver a cron twice) send it at most once. Notice: "Mañana tenés turno" / "{service} con {barber} a las HH:MM", url `/reserva/{token}`. A failed push is NOT retried (the push service already keeps it 24 h for an offline phone; 404/410 and VAPID errors would fail again): the row is deleted, so the agenda says "No pidió aviso: recordale por WhatsApp" and the barber reminds by hand. A sender that throws counts as a failed push (dropped the same way), and a reminder whose account has an invalid time zone is dropped and logged (the agenda falls back to WhatsApp) instead of stopping the run. Accepted at-most-once trade-off: if the process dies between claim and push, or the drop after a failure also fails (logged), the row stays "sent" and the agenda shows it as sent. Returns `{ sent, dropped, failed }` and never throws per reminder.
- **Agenda:** `booking.day` returns `reminder: "none" | "on" | "sent"` per booking (left join), so the barber knows whom to remind by WhatsApp.
- **Cron route:** public in the middleware (`/api/cron(.*)`), guarded by `CRON_SECRET` (`isCronAuthorized`: constant-time compare; without the secret it refuses every call and logs `cron: CRON_SECRET is not set`). The e2e pins both: no secret = 401, secret = 200.

## Notification module (barber's history)

Every notice public booking pushes is also stored, so the barber can read it later even when the push was lost or never enabled. Copied and trimmed from Fulbbo's notifications (ADR 0005): no templates, delivery rows, priority or user-to-user sending.

- **Writing:** `recordNotice(accountId, professionalId, { kind, title, body, url })` (exported by `notification.router.ts`, injected into the public booking service). Public booking writes it BEFORE the push, with the same title/body/url; a failed write is logged and never fails the booking or stops the push.
- **Reading:** `notification.list` (newest first; `cursor` is the last row's id, the service fetches one extra row to return `nextCursor`), `notification.unreadCount` (`count(*)` on a partial index of unread rows), `notification.markRead` and `notification.markAllRead` (one scoped `UPDATE` each; a read notice keeps its first `readAt`). All `professionalProcedure`, ids from context only. A cursor of another barber matches no row, so nothing leaks.
- **Index order:** the list index is `created_at DESC NULLS LAST, id DESC NULLS LAST` (Drizzle's `.desc()`). Postgres treats plain `ORDER BY ... DESC` as NULLS FIRST and would add a sort step, so the query orders `desc nulls last` explicitly. `notification.repository.integration.test.ts` pins it with EXPLAIN (seq scan off): no `Sort` node.
- Retention: rows are never deleted yet (follow-up).

## Demo module (live demo, `odd/tasks/live-demo.md`)

- `lib/demo.ts`: `demoUserId()` reads `DEMO_CLERK_USER_ID`; `isDemoUser(clerkUserId)` is true only for that user, and always false while the variable is unset (demo off).
- `modules/demo/demo-seed.ts`: `buildDemoSeed(now)` is pure. It returns the demo barber (`/demo`, individual account), services, weekly hours, a day off in 9 days, three weeks of attended / no-show history, today and the next five days booked, one manual block today, two waitlist entries and three notifications, all relative to `now` in `America/Argentina/Buenos_Aires`. Phones are fake (`5491155500xxx`). Its tests check what the database would reject (overlapping active bookings, bookings outside the weekly hours).
- `demo.repository.ts`: `replaceDemoAccount(clerkUserId, seed)` deletes the user's account and every child row (FKs are RESTRICT, so children first; push subscriptions included) and inserts the seed, in one transaction. It throws `DemoSlugTakenError` when the `demo` slug belongs to another user, so a real barber is never overwritten.
- `resetDemo()` (exported from `@acme/api`) is called by the nightly cron `/api/cron/reset-demo`; it is a no-op while the demo is off.
- Panel entry: `demo.startSession` (public mutation, no input, per-IP limited by `RATE_LIMITS.demoSession`) returns `{ ticket }`, a Clerk sign-in token for the demo user only, valid 60 s (`createSignInToken`). If the demo user has no account yet (a deploy before the first nightly reset), it seeds it first: without an account the panel would show onboarding, which the demo cannot finish (photo upload is refused). NOT_FOUND "La demo no está disponible" while the demo is off. The web page `/probar` signs in with it (`signIn.create({ strategy: "ticket" })`).
- Guards: every visitor shares the demo session, so `nonDemoProtectedProcedure` / `nonDemoProfessionalProcedure` (`trpc.ts`) refuse the demo user with FORBIDDEN "Esto no se puede cambiar en la demo". They wrap `account.signPhotoUpload`, `updatePhoto`, `gallery.signUpload`, `gallery.add`, `gallery.remove`, `updateProfile`, `updateSettings`, `editProfile`, `service.create`, `service.update`, `service.setActive` (public-page content), and `push.subscribe` (a visitor's phone would get the demo's pushes). Hours, bookings and attendance stay open: they are the demo. `visiblePhone` (`modules/demo/demo-phone.ts`) masks visitor-entered phones in `booking.day`, `booking.reminderList`, `booking.clients`, and `waitlist.pending`; contacts in `DEMO_SEED_PHONES` remain visible. A new mutation that changes the public page or reaches a device must use the guards too.
- `account.me`, `publicBooking.profile` and `publicBooking.get` return `isDemo` (injected `isDemoUser`), so the panel and `/demo` can show their banners.
- `DEMO_SLUG` (`demo`, in `@acme/db`) is a public booking page, so it is not in `RESERVED_SLUGS`; `signupSlugProblem` refuses it in `account.checkSlug` and `account.onboard`, so no real barber can take the demo's link.
