# Live demo

## In plain words

A visitor can try a fictional barber's public page and shared agenda. The panel uses a real shared sign-in identity, not a private copy for each visitor. Some settings are deliberately locked, while allowed changes are visible to everyone and reset daily. Existing signed-in users are offered their own agenda instead of having their session silently replaced.

## What it does

Visitors can book with a fictional barber at `/demo` and open the same real panel from `/probar`. Everyone shares the demo account. Nightly reset replaces the data, so this is not a private sandbox or a place for real customer information.

Both demo entry pages keep a sticky return to the landing's demo section (`/#demo`) and the same free-trial CTA as the landing (`/sign-in?prueba=1`). With an open session (usually the shared demo one) that CTA signs out first, or sign-in would land back in the demo agenda. A fresh, upcoming demo booking shows those exits alongside the normal booking confirmation, including the private management link. Reopened or cancelled bookings and bookings with real businesses never show that closing screen.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Open demo panel entry"] --> B{"Already signed in?"}
B -->|Yes| C["Open current agenda without replacing session"]
B -->|No| D["Request demo access"]
D --> E{"Demo configured and login succeeds?"}
E -->|No| F["Show unavailable or retry message"]
E -->|Yes| G["Explore shared agenda with restrictions"]
G --> H["Book through fictional public page"]
G --> I["Sign out before creating own account"]
J["Daily reset"] --> K["Replace data; old demo links may disappear"]
K --> G
```

### Implementation trace

1. The fictional public page uses the ordinary public booking route. The server recognizes the configured demo identity and shows the demo navigation rather than trusting the slug. The booking anchor clears the sticky demo navigation, and the booking sheet still opens above it.

2. The demo-entry screen offers the existing agenda to someone already signed in. Otherwise the demo session action, `demo.startSession`, seeds the shared business only if missing and requests a sixty-second Clerk ticket for the fixed demo user.

3. The browser activates that ticket session and opens the agenda. It cannot choose an arbitrary user to impersonate.

4. The authenticated daily reset builds fresh relative-date examples and replaces only the demo user's business rows in a transaction. This changes identifiers and reservation links; a failed transaction preserves the old data.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Demo entry
  participant Router as Demo router
  participant Service as Demo service
  participant Repository as Demo repository
  participant DB as Postgres
  participant Clerk as Clerk

UI->>Router: Start demo session
Router->>Service: Fixed configured demo identity
alt Demo not configured
  Service-->>UI: Not found
else Enabled
  Service->>Repository: Seed if missing using relative dates
  Repository->>DB: Lock and transaction, protect foreign slug owner
  alt Seed failure or slug conflict
    Service-->>UI: Friendly failure
  else Seed available
    Service->>Clerk: Create short-lived ticket
    alt Clerk fails
      Service-->>UI: Friendly failure
    else Ticket issued
      Service-->>UI: Ticket
      UI->>Clerk: Activate ticket session
      UI->>UI: Open shared agenda
    end
  end
end
Note over Service,DB: Daily authenticated reset atomically replaces only demo-owned rows
```

Source trace: `packages/api/src/modules/demo/demo.router.ts`, `packages/api/src/modules/demo/demo.service.ts`, `packages/api/src/modules/demo/demo.repository.ts`.

## Shared demo data lifecycle

This describes whether the configured demo identity has seeded business rows. A reset replaces data, not the Clerk identity itself. Tickets expire separately after sixty seconds; resetting can invalidate old reservation links because new rows and tokens are generated.

```mermaid
stateDiagram-v2
state "Demo business missing" as Missing
state "Shared seeded business" as Seeded
Missing --> Seeded: First entry seeds successfully
Seeded --> Seeded: Entry keeps existing data
Seeded --> Seeded: Daily reset replaces all demo-owned data
Seeded --> Seeded: Failed reset transaction preserves old data
```

| Transition                                 | Source evidence                                        |
| ------------------------------------------ | ------------------------------------------------------ |
| First entry and existing-account no-op     | `packages/api/src/modules/demo/demo.repository.ts:139` |
| Atomic replacement and rollback on failure | `packages/api/src/modules/demo/demo.repository.ts:135` |
| Daily reset orchestration                  | `packages/api/src/modules/demo/demo.service.ts:28`     |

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

- Disabled when DEMO_CLERK_USER_ID is unset. startSession returns not-found error (`NOT_FOUND`); reset returns skipped true.
- Demo session endpoint: 20/IP/fixed hour. Clerk ticket expires after 60 seconds and cannot select a request-provided user id.
- Reset configured for 07:00 UTC daily (04:00 Buenos Aires) in `apps/nextjs/vercel.json`.
- Seed uses America/Argentina/Buenos_Aires; Monday-Friday 09:00-13:00 and 14:00-20:00, Saturday 09:00-14:00, Sunday closed. Five services, prior 21 days through next 5 days of visits, a block on an open today, day off in 9 days, two waitlist entries and three notices.
- Photo/profile/settings/gallery/service changes and barber push subscribe are refused by non-demo guards. Hours, appointments, attendance and client notes remain writable; reset clears them.
- Public booking skips phone verification only for the server-resolved demo user. WhatsApp reminder delivery skips demo. Normal API IP limits still apply.

## Edge cases and failure handling

Demo-slug collision error (`DemoSlugTakenError`) aborts rather than overwriting another user who owns the demo slug. Initial seeding failure or Clerk failure returns a friendly error. A failed nightly reset returns 500 and logs it; the old state survives transaction failure. Every reset changes DB identities and booking tokens, so old demo links can become not-found error (`NOT_FOUND`). The seed intentionally contains invented contacts, not claims about real people. The panel's signup action signs out first so Clerk does not send the visitor back into the shared account.

## Security and tenant isolation notes

This is deliberate shared identity, not one tenant per visitor. Visitor-entered phones keep their prefix but mask their final four characters; seeded synthetic phones remain readable. Client record aliases prevent raw phone-derived keys from undoing that mask. Names/notes and allowed edits are still shared. Child deletion is constrained to accounts owned by the configured demo user. Client reminder device table (`booking_reminder`) rows cascade from deleted bookings; signup/trial abuse tables are not reset as demo child data.

Unverified: configured demo Clerk user and live nightly reset health require deployment inspection.

## Tests that cover it

- `packages/api/src/modules/demo/__tests__/demo-seed.test.ts`
- `packages/api/src/modules/demo/__tests__/demo.repository.integration.test.ts`
- `packages/api/src/modules/demo/__tests__/demo.service.test.ts`
- `packages/api/src/modules/demo/__tests__/demo.router.test.ts`
- `apps/nextjs/src/app/probar/__tests__/demo-entry.test.tsx`
- `apps/nextjs/src/app/_components/__tests__/demo-strip.test.tsx`
- `apps/nextjs/src/app/[slug]/__tests__/public-booking-page.test.tsx`
- `apps/nextjs/src/app/reserva/[token]/__tests__/reservation-container.test.tsx`

## Related ADRs/docs

[Map](../map.md), [public booking](public-booking.md), [agenda](agenda.md), [access](access.md), [web guidance](../../apps/nextjs/CLAUDE.md).
