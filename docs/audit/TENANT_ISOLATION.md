# Tenant isolation inventory (TEN-001)

**Date:** 2026-12-03 · **Branch:** `audit/ten-001` (stacked on `fix/sec-003-telemetry-scrub`) · **Method:** static read of routers, services, repositories, procedure builders, route handlers and middleware, plus the names of existing tests. No integration test, database, Clerk or Cloudinary call was run for this inventory; "existing test" means a test file that asserts the case, not a fresh result. Task state lives in [BACKLOG](BACKLOG.md#ten-001).

## Verdict

Every private tRPC procedure derives `accountId` and `professionalId` from the Clerk session (`professionalProcedure`, `packages/api/src/trpc.ts:192–233`); routers pass only `ctx` ids, and every professional-owned repository query filters by **both** ids. Public surfaces resolve the owner from a slug or a booking token. No cross-tenant read or write path was found. The remaining items are defense in depth (no RLS, single DB role), not-yet-implemented shop roles, and low-severity storage edges.

**Counts:** 47 boundaries · **OK 42** · **GAP 2** · **NEEDS-DECISION 3**.

## How scoping works

| Layer | Mechanism | Evidence |
| --- | --- | --- |
| Session | Clerk middleware protects every route except an explicit list; `/api/trpc`, `/api/cron`, `/api/og`, `/api/deposit-proof` and `/api/deposit-proof/client` are public and authorize themselves | `apps/nextjs/src/middleware.ts:8–38` |
| Tenant resolution | `resolveIndividual` maps `ctx.auth.userId` to an `individual` account whose owner **and** professional are that user | `packages/api/src/trpc.ts:215–233`, `account.repository.ts:50–64` |
| Router rule | Routers pass `ctx.accountId`/`ctx.professionalId`; Zod strips unknown input keys | e.g. `booking.router.ts:34–110`, `deposit.router.ts:29–34` |
| Repository rule | `owned(accountId, professionalId)` helper per table | `booking.repository.ts:99–103`, `deposit.repository.ts:27–31`, `service.repository.ts:13–15`, `schedule.repository.ts:35–42`, `clients.repository.ts:6–9`, `gallery.repository.ts:15–17`, `notification.repository.ts:8–10`, `push.repository.ts:20–22` |
| Relationships | Composite `(accountId, professionalId)` foreign keys | `packages/db/src/__tests__/integration/account-constraints.integration.test.ts` |
| Roles (shops) | `orgProcedure(capability)` + `hasCapability`; **not wired to any procedure** | `trpc.ts:131–156`, `auth/capabilities.ts` |
| Database | One connection string (`POSTGRES_URL`) used by every request; RLS enabled on every table (migration `0034`, declared with `.enableRLS()`), no `CREATE POLICY` | `packages/db/src/client.ts:22`; production role is `postgres` (`rolbypassrls = true`, not superuser; verified read-only in Supabase 2026-12-03) |

## Boundary matrix

### Private tRPC procedures (professionalProcedure family)

| Boundary | File:line | Scoping mechanism | Negative test / gap | Verdict |
| --- | --- | --- | --- | --- |
| `booking.day`, `createBlock`, `createAppointment`, `cancel`, `markAttendance`, `markReminderSent` | `booking.router.ts:34–92`; `booking.repository.ts:150–352,518–550` | ctx ids; `owned()` on every select/update; service lookup scoped (`findService` 187–195) | `booking.repository.integration.test.ts:628,815`; `booking.service.test.ts:927,1168` | OK |
| `booking.reminderList`, `clients`, `attendanceStats`, `incomeSummary` | `booking.router.ts:81–110`; `booking.repository.ts:372–480` | `owned()`; client key computed in SQL inside scope | `booking.repository.integration.test.ts:628`; `client-history.integration.test.ts` | OK |
| `clients.record`, `clients.saveNote` (opaque `clientKey`) | `clients.router.ts:18–35`; `clients.repository.ts:6–46`; `booking.repository.ts:482–511` | key only matched inside `(accountId, professionalId)`; foreign key → empty / `NOT_FOUND` | `clients.repository.integration.test.ts:54`; `clients.service.test.ts:58` | OK |
| `deposit.pendingDeposits`, `approveDeposit`, `payAtVenue`, `rejectDeposit`, `resolveLateDeposit`, `openProof` | `deposit.router.ts:38–90`; `deposit.repository.ts:46–171` | `owns(scope)` + receipt revision on every read/update | `deposit.repository.integration.test.ts:138,220,293`; `deposit.router.test.ts:39`; `deposit.service.test.ts:189` | OK |
| `schedule.*` (5 procedures) | `schedule.router.ts:21–48`; `schedule.repository.ts:35–131` | `weeklyOwned`/`exceptionOwned`; bulk `replaceWeekly` scoped | `schedule.repository.integration.test.ts:61,84,165,187,205`; `schedule.service.test.ts:142` | OK |
| `service.list`, `create`, `update`, `setActive` | `service.router.ts:23–40`; `service.repository.ts:13–50` | `owned()`; insert takes ctx ids | `service.repository.integration.test.ts:43,78`; `service.service.test.ts:55` | OK |
| `gallery.list`, `add`, `remove` | `gallery.router.ts:24–45`; `gallery.repository.ts:15–70` | `owned()`; delete scoped | `gallery.repository.integration.test.ts:65,94`; `gallery.service.test.ts:141` | OK |
| `notification.list` (cursor), `unreadCount`, `markRead`, `markAllRead` | `notification.router.ts:25–40`; `notification.repository.ts:20–97` | `ofBarber()`; cursor subquery also filters account + professional | `notification.repository.integration.test.ts:89` (foreign cursor returns nothing) | OK |
| `push.subscribe`, `unsubscribe`, `publicKey` | `push.router.ts:37–46`; `push.repository.ts:28–84` | insert with ctx ids; endpoint takeover requires matching device keys; deactivate scoped | `push.repository.integration.test.ts:59,75` | OK |
| `waitlist.pending`, `markNotified` | `waitlist.router.ts:69–78`; `waitlist.repository.ts:104–318`; `waitlist.service.ts:355–375` | scoped `findOpenEntry` before the id-only `claimNotice`; notice carries account (composite) | `waitlist.repository.integration.test.ts:81,137`; `waitlist.service.test.ts:462` | OK |
| `account.updateProfile`, `updateDeposit`, `updateSettings`, `editProfile`, `updatePhoto` | `account.router.ts:72–102`; `account.repository.ts` | ctx ids; settings schema omits access fields | `account.repository.integration.test.ts:164` | OK |
| `account.me`, `onboard`, `checkSlug`, `signPhotoUpload`, `phoneCodeRequired`, `requestPhoneCode`, `verifyPhoneCode` | `account.router.ts:47–70` | keyed by `ctx.auth.userId` (no account yet); slug uniqueness is global by design | `account.repository.integration.test.ts:89`; `account.service.test.ts:95` | OK |
| Shop accounts reaching professional procedures | `account.repository.ts:55–60` | resolver requires `kind = individual` and owner = professional = caller | No test with a `shop` account owned by the caller (integration) | GAP → [TEN-004](BACKLOG.md#ten-004) |

### Procedure builders and roles

| Boundary | File:line | Scoping mechanism | Negative test / gap | Verdict |
| --- | --- | --- | --- | --- |
| `protectedProcedure` | `trpc.ts:91–102` | `UNAUTHORIZED` without `userId` | `professional-procedure.test.ts:76` | OK |
| `professionalProcedure` / `anyAccessProfessionalProcedure` | `trpc.ts:192–243` | server resolver; expired accounts read-only | `professional-procedure.test.ts:45–124` | OK |
| `nonDemo*` guards | `trpc.ts:109–123,246–251` | refuses the shared demo user | router tests per module (e.g. `account.router.test.ts`) | OK |
| `orgProcedure(capability)`: no org (removed member), insufficient role, unknown role | `trpc.ts:131–156`; `auth/capabilities.ts` | Clerk `orgId`/`orgRole` from the session; policy map | **Added:** `packages/api/src/__tests__/org-procedure.test.ts` (6 cases, pass); `auth/__tests__/capabilities.test.ts` | OK (unused in production) |
| Shop membership authority, revocation, former-member links | n/a | not implemented; no Clerk webhook, no membership table sync | — | NEEDS-DECISION → [TEN-002](BACKLOG.md#ten-002) |
| `adminProcedure` (`admin.accounts`, `extend`, `suspend`, `reactivate`, `setUntil`) | `trpc.ts:162–170`; `admin.repository.ts:14–79` | env allowlist `ADMIN_USER_IDS`; others get `NOT_FOUND`; deliberate cross-account list | `admin-procedure.test.ts:21–31`; `admin.router.test.ts` | OK (documented exception) |

### Public surfaces and projections

| Boundary | File:line | Scoping mechanism | Negative test / gap | Verdict |
| --- | --- | --- | --- | --- |
| `publicBooking.profile` | `public-booking.service.ts:305–347`; `public-booking.repository.ts:86–120` | slug → active professional; explicit projection, no account/professional ids, no settings, no clerk id | `public-booking.service.test.ts` | OK |
| `publicBooking.activeSlugs` | `public-booking.repository.ts:75–84` | cross-account by design; slugs only, demo excluded | `public-booking.repository.integration.test.ts` | OK |
| `publicBooking.slots`, `weekSlots`, `rescheduleSlots` | `public-booking.router.ts:77–99` | slug/token resolve owner; foreign service = `NOT_FOUND` | `public-booking.repository.integration.test.ts:1103,1114`; `public-booking.service.test.ts:326` | OK |
| `publicBooking.create`, `requestCode`, `verifyCode` | `public-booking.router.ts:67–89` | slug resolves account; proof bound to account + phone | `public-booking.service.test.ts:401` | OK |
| `publicBooking.get`, `cancel`, `reschedule` (bearer token) | `public-booking.repository.ts:258–343`; view `public-booking.service.ts:595–641` | 32-byte token; view omits token, phone, ids, receipt id; updates re-check account + professional | `public-booking.repository.integration.test.ts:733` | OK |
| `bookingReminder.status`, `subscribe`, `unsubscribe` | `booking-reminder.router.ts:54–67`; `booking-reminder.repository.ts:31–41` | token-only; endpoint host allowlist | `booking-reminder.router.test.ts:80` | OK |
| `waitlist.join` | `waitlist.router.ts:65–67` | slug + phone proof | `waitlist.service.test.ts:152` | OK |
| `demo.startSession` | `demo.router.ts:34` | sign-in ticket for the demo user only; demo guards | `demo` router/service tests | OK (documented exception) |
| `health.check`, `/api/version` | `health.router.ts:11`; `app/api/version/route.ts` | no tenant data | `version/route.test.ts` | OK |
| `/api/og/[slug]` | `app/api/og/[slug]/route.tsx` | reuses `publicBooking.profile` projection | `app/api/og/__tests__` | OK |

### Route handlers, files and receipts

| Boundary | File:line | Scoping mechanism | Negative test / gap | Verdict |
| --- | --- | --- | --- | --- |
| `GET /api/deposit-proof/[bookingId]` (professional) | `app/api/deposit-proof/[bookingId]/route.ts:9–22`; `deposit.router.ts:95–99` | behind Clerk middleware; server caller runs `professionalProcedure` + scoped `findProof` with revision | `deposit.repository.integration.test.ts:138` (colleague → `NOT_FOUND`); `deposit.router.test.ts:117`; route test | OK |
| `POST /api/deposit-proof` (client upload) | `app/api/deposit-proof/route.ts:49–82`; `public-booking.service.ts:690–760` | token resolves tenant; server-built path `{folder}/deposit-proofs/{accountId}/{bookingId}/{random}`; size/type/IP limits | `deposit-proof.service.test.ts`; `route.test.ts` | OK |
| `GET /api/deposit-proof/client?token=` | `app/api/deposit-proof/client/route.ts:9–21`; `public-booking.service.ts:651–661` | token → booking's own receipt id; IP limit | `client/route.test.ts` | OK |
| Profile/gallery photo public ids | `account.service.ts:103,207`; `gallery.service.ts:36`; `lib/photo-upload.ts:75–76` | `startsWith("{folder}/professionals/{clerkUserId}/")`; destroy only inside prefix | `account.service.test.ts:95,321`; `gallery.service.test.ts:55,130` | GAP (low) → [TEN-005](BACKLOG.md#ten-005): `..` segments are not rejected; Cloudinary literal treatment not verified |
| Signed uploads (`signPhotoUpload`, `gallery.signUpload`) | `lib/photo-upload.ts:75–90` | signature fixes folder and public id prefix per Clerk user | `photo-upload` tests | OK |

### System jobs crossing tenants (justified)

| Job | File | Why it crosses tenants | Scope of writes | Verdict |
| --- | --- | --- | --- | --- |
| `sendDueReminders` | `cron/booking-reminders/route.ts`; `booking-reminder.repository.ts` | reminders for every account's tomorrow | claims by booking id it read; skips expired accounts and demo | OK |
| `runDepositHoldJob` | `cron/deposit-holds/route.ts`; `deposit-holds.repository.ts` | expiry and reminders of every hold | guarded updates by id; `deposit-holds.integration.test.ts:69` | OK |
| `pruneDepositProofs` | `cron/prune-deposit-proofs/route.ts`; `prune-deposit-proofs.repository.ts` | retention across accounts | clears exact scoped ids; `deposit.repository.integration.test.ts:376` | OK |
| `expireWaitlist`, `purgeRateLimits`, `retryPhotoDeletions` | `cron/booking-reminders/route.ts` | housekeeping | time-based / queued ids only | OK |
| `resetDemo` | `cron/reset-demo/route.ts`; `demo.repository.ts:39–74` | deletes the account owned by `DEMO_CLERK_USER_ID` | refuses if a real user holds the `demo` slug and, since TEN-005, if `DEMO_CLERK_USER_ID` owns any barber whose slug is not the current demo slug; renaming the demo slug therefore makes the cron refuse until the old demo account is removed by hand | OK → [TEN-005](BACKLOG.md#ten-005) |
| All cron routes | `lib/cron-auth.ts` | `CRON_SECRET` bearer, constant-time, fail closed | `cron/{booking-reminders/__tests__,deposit-holds,prune-deposit-proofs}/route.test.ts`; `reset-demo` has no route test | OK |

### Data store, caches, exports

| Boundary | Evidence | Verdict |
| --- | --- | --- |
| Row-level security / DB role | RLS enabled on all 21 public tables with no policies (verified read-only in Supabase 2026-12-03; now versioned in migration `0034`); the app role bypasses RLS, so isolation is application-layer; the role inside `POSTGRES_URL` is `postgres`, which has `rolbypassrls = true` and is not a superuser (verified read-only 2026-12-03) | DECIDED (owner, 2026-12-03) → [TEN-003](BACKLOG.md#ten-003) |
| React Query cache | SSR hydration only (`trpc/query-client.ts`), no persisted cache | OK |
| Customer `localStorage` (`turno:my-bookings`, `turno:phone-proofs`) | `apps/nextjs/src/lib/my-bookings.ts:12`, `phone-proofs.ts:8`: booking tokens and phone proofs on the visitor's device | NEEDS-DECISION → [BOOK-003](BACKLOG.md#book-003) (shared-device policy) |
| Onboarding draft (`tl_onboarding_draft_v1`) | `apps/nextjs/src/lib/onboarding-draft.ts:10`: not keyed by Clerk user; cleared once the account exists | OK with note → [TEN-005](BACKLOG.md#ten-005) |
| Service worker | `apps/nextjs/public/sw.js`: caches only the offline page | OK |
| Export / delete | No export or account-deletion endpoint; privacy requests are manual ([DB-003](BACKLOG.md#db-003)) | OK (nothing to scope) |
| Webhooks | No `app/api/webhooks` route on this branch | OK (nothing to scope) |

## Not covered

Runtime proof (integration and e2e suites were not run for this task), Clerk organization settings, Cloudinary access mode and path handling, the production DB role, and Mercado Pago code on other branches.
