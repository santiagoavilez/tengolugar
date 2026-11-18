# Live demo

## What it does

Visitors can book with a fictional barber at `/demo` and open the same real panel from `/probar`. Everyone shares the demo account. Nightly reset replaces the data, so this is not a private sandbox or a place for real customer information.

## Flow

1. `/demo` uses the ordinary slug page. `publicBooking.profile` returns isDemo from the resolved barber's Clerk identity; DemoStrip links to the panel/signup.
2. `/probar` renders DemoEntry. If already signed in, it offers the existing agenda and does not replace the session.
3. `demo.startSession` -> demo service -> seedDemoAccountIfMissing. A transaction locks by configured demo user id and seeds only if missing.
4. The demo router requests a Clerk sign-in token; the browser signs in with ticket strategy, activates the session and opens `/agenda`.
5. `/api/cron/reset-demo` -> resetDemo -> service.reset -> buildDemoSeed(now) -> repository.replaceDemoAccount. One transaction removes the demo's old rows and inserts the fresh account/professional/catalog/schedule/bookings/waitlist/notices.

```mermaid
flowchart LR
  Public[demo slug page] --> Book[Ordinary public booking]
  Entry[DemoEntry] --> Session[demo.startSession]
  Session --> Seed[Seed if missing]
  Seed --> Clerk[60-second Clerk ticket]
  Clerk --> Panel[Shared agenda]
  Cron[Reset cron] --> Replace[Atomic account replacement]
  Replace --> Data[(Fresh relative-date demo rows)]
  Data --> Panel
```

## Key files

| File                                                    | Role                                                                  |
| ------------------------------------------------------- | --------------------------------------------------------------------- |
| `apps/nextjs/src/app/probar/_components/demo-entry.tsx` | Ticket login and existing-session safeguard.                          |
| `apps/nextjs/src/app/_components/demo-strip.tsx`        | Public/panel demo banner and signup path.                             |
| `packages/api/src/lib/demo.ts`                          | Reads configured DEMO_CLERK_USER_ID.                                  |
| `packages/api/src/modules/demo/demo.router.ts`          | Rate-limited ticket endpoint and 60-second expiry.                    |
| `packages/api/src/modules/demo/demo.service.ts`         | Start/reset orchestration and friendly failures.                      |
| `packages/api/src/modules/demo/demo.repository.ts`      | Seed lock, child cleanup, replacement and real-slug-owner protection. |
| `packages/api/src/modules/demo/demo-seed.ts`            | Pure date-relative seed.                                              |
| `packages/api/src/modules/demo/demo-phone.ts`           | Visitor phone masking, seeded-phone exception.                        |
| `apps/nextjs/src/app/api/cron/reset-demo/route.ts`      | Secret-authenticated reset.                                           |
| `packages/api/src/trpc.ts`                              | nonDemo guards.                                                       |

## Business rules and limits

Rule anchors: `packages/api/src/modules/demo/demo-seed.ts:141`, `packages/api/src/modules/demo/demo.repository.ts:37`.

- Disabled when DEMO_CLERK_USER_ID is unset. startSession returns NOT_FOUND; reset returns skipped true.
- Demo session endpoint: 20/IP/fixed hour. Clerk ticket expires after 60 seconds and cannot select a request-provided user id.
- Reset configured for 07:00 UTC daily (04:00 Buenos Aires) in `apps/nextjs/vercel.json`.
- Seed uses America/Argentina/Buenos_Aires; Monday-Friday 09:00-13:00 and 14:00-20:00, Saturday 09:00-14:00, Sunday closed. Five services, prior 21 days through next 5 days of visits, a block on an open today, day off in 9 days, two waitlist entries and three notices.
- Photo/profile/settings/gallery/service changes and barber push subscribe are refused by non-demo guards. Hours, appointments, attendance and client notes remain writable; reset clears them.
- Public booking skips phone verification only for the server-resolved demo user. WhatsApp reminder delivery skips demo. Normal API IP limits still apply.

## Edge cases and failure handling

DemoSlugTakenError aborts rather than overwriting another user who owns the demo slug. Initial seeding failure or Clerk failure returns a friendly error. A failed nightly reset returns 500 and logs it; the old state survives transaction failure. Every reset changes DB identities and booking tokens, so old demo links can become NOT_FOUND. The seed intentionally contains invented contacts, not claims about real people. The panel's signup action signs out first so Clerk does not send the visitor back into the shared account.

## Security and tenant isolation notes

This is deliberate shared identity, not one tenant per visitor. Visitor-entered phones keep their prefix but mask their final four characters; seeded synthetic phones remain readable. Client record aliases prevent raw phone-derived keys from undoing that mask. Names/notes and allowed edits are still shared. Child deletion is constrained to accounts owned by the configured demo user. booking_reminder rows cascade from deleted bookings; signup/trial abuse tables are not reset as demo child data.

Unverified: configured demo Clerk user and live nightly reset health require deployment inspection.

## Tests that cover it

- `packages/api/src/modules/demo/__tests__/demo-seed.test.ts`
- `packages/api/src/modules/demo/__tests__/demo.repository.integration.test.ts`
- `packages/api/src/modules/demo/__tests__/demo.service.test.ts`
- `packages/api/src/modules/demo/__tests__/demo.router.test.ts`
- `apps/nextjs/src/app/probar/__tests__/demo-entry.test.tsx`
- `apps/nextjs/src/app/_components/__tests__/demo-strip.test.tsx`

## Related ADRs/docs

[Map](../map.md), [public booking](public-booking.md), [agenda](agenda.md), [access](access.md), [web guidance](../../apps/nextjs/CLAUDE.md).
