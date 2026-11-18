# WhatsApp phone verification

## In plain words

A WhatsApp code proves that the person can receive messages at the number they entered. They type six digits and can correct mistakes until the attempt limit or expiry is reached. A successful check gives this browser a reusable proof for later bookings with that business and number. This is not a client account, and the private reservation link is a different secret.

## What it does

The client proves control of a WhatsApp number before booking or joining the waitlist when the server flag requires it. This browser can remember the proof for 90 days. It is not a customer login.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Enter WhatsApp number"] --> B{"Valid remembered proof?"}
B -->|Yes| C["Continue booking or waitlist"]
B -->|No| D["Ask for six-digit code"]
D --> E{"Send allowed and not definitely rejected?"}
E -->|No| F["Read error; retry later within limits"]
E -->|Yes| G["Enter received code"]
G --> H{"Correct, unused and within ten minutes?"}
H -->|Yes| I["Remember proof and continue"]
H -->|Wrong with attempts left| G
H -->|Expired or exhausted| D
```

### Implementation trace

1. The public booking and waitlist forms request a code through the public request action, `publicBooking.requestCode`. The server resolves the business from the public link before asking the verification service to reserve a hashed code under a phone lock.

2. The WhatsApp provider sends outside the transaction. Confirmed success retires only the older unused rows captured during reservation; definite rejection deletes the new reservation; uncertain delivery retains it.

3. The verify action, `publicBooking.verifyCode`, checks the latest unused code under the lock. A wrong attempt is committed before returning its error; a correct code is consumed with insertion of a proof hash.

4. The browser proof store, `apps/nextjs/src/lib/phone-proofs.ts`, remembers the returned secret. Booking and waitlist services independently check its owner, normalized phone, hash and expiry before writing.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Code form
  participant Router as Public booking router
  participant Service as Phone verification service
  participant Repository as Verification repository
  participant DB as Postgres
  participant Meta as Meta WhatsApp

UI->>Router: Request code for slug and phone
Router->>Service: Through public booking service after slug and access lookup
Service->>Repository: Lock phone and reserve hash
Repository->>DB: Count recent requests and insert
alt Send budget exhausted
  Repository-->>UI: Too many requests through service
else Reservation stored
  Service->>Meta: Send outside transaction
  alt Definite rejection
    Service->>Repository: Delete only this reservation
    Repository->>DB: Delete under phone lock
    Service-->>UI: Sending unavailable
  else Uncertain delivery
    Service-->>UI: Accept request, keep reservation
  else Confirmed delivery
    Service->>Repository: Retire captured older codes
    Repository->>DB: Mark prior rows used
  end
end
UI->>Router: Verify entered code
Router->>Service: Through public booking service after slug lookup
Service->>Repository: Locked latest-code check
Repository->>DB: Read latest unused code
alt Wrong code
  Service->>Repository: Increment attempts and commit
  Repository->>DB: Persist failed attempt
  Service-->>UI: Wrong code or attempt limit
else Expired or exhausted
  Service-->>UI: Request new code
else Valid
  Service->>Repository: Consume code and insert proof hash atomically
  Repository->>DB: Commit
  Service-->>UI: Raw proof and expiry for browser storage
end
```

Source trace: `packages/api/src/modules/phone-verification/phone-verification.service.ts`, `packages/api/src/modules/phone-verification/phone-verification.repository.ts`, `packages/api/src/modules/public-booking/public-booking.router.ts`.

## Verification code lifecycle

These are conceptual validity states derived from timestamps, attempts and row existence; there is no code-status column. Delivery happens outside the reservation transaction. An uncertain send can still arrive, so it keeps both the reservation and its send-budget use. Previously captured unused codes are retired only after confirmed success.

```mermaid
stateDiagram-v2
state "Reserved unused code" as Reserved
state "Consumed or retired" as Used
state "Expired" as Expired
state "Attempts exhausted" as Exhausted
state "Reservation deleted" as Deleted
[*] --> Reserved: Within send budget
Reserved --> Reserved: Send confirmed or uncertain
Reserved --> Reserved: Wrong code below five attempts
Reserved --> Deleted: Definite sender rejection
Reserved --> Used: Correct code or newer successful request retires it
Reserved --> Exhausted: Fifth wrong attempt
Reserved --> Expired: Ten-minute deadline reached
```

| Transition                                                                  | Source evidence                                                                                                                                                  |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reserve and ten-minute expiry                                               | `packages/api/src/modules/phone-verification/phone-verification.service.ts:87`                                                                                   |
| Delivery success or uncertainty keeps reservation; rejection deletes it     | `packages/api/src/modules/phone-verification/phone-verification.service.ts:112`                                                                                  |
| Wrong attempts, exhausted cap and expiry refusal                            | `packages/api/src/modules/phone-verification/phone-verification.service.ts:134`                                                                                  |
| Correct code consumes; successful newer request retires captured prior rows | `packages/api/src/modules/phone-verification/phone-verification.service.ts:170`; `packages/api/src/modules/phone-verification/phone-verification.service.ts:129` |

## Phone proof lifecycle

A proof is reusable until expiry, not consumed by a booking. Only its hash is stored on the server. Forgetting it in the browser does not revoke the stored proof. Signup uses separate user-owned storage rather than the business-owned public proof store.

```mermaid
stateDiagram-v2
state "Valid reusable proof" as Valid
state "Expired proof" as Expired
[*] --> Valid: Correct code stores hash and returns secret
Valid --> Valid: Matching owner and phone use proof again
Valid --> Expired: Ninety-day deadline reached
```

| Transition                     | Source evidence                                                                                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Issuance and ninety-day expiry | `packages/api/src/modules/phone-verification/phone-verification.service.ts:168`                                                                                     |
| Reusable check and expiry      | `packages/api/src/modules/phone-verification/phone-verification.service.ts:184`; `packages/api/src/modules/phone-verification/phone-verification.repository.ts:114` |

## Key files

| File                                                                           | Role                                                                           |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| `packages/api/src/modules/phone-verification/phone-verification.service.ts`    | requestCode, verifyCode, isVerified; hashing, expiry and delivery states.      |
| `packages/api/src/modules/phone-verification/phone-verification.repository.ts` | Account/phone scoped store and global per-phone send budget.                   |
| `packages/api/src/modules/public-booking/public-booking.router.ts`             | WHATSAPP_BOOKING_CODE wiring and IP-limited endpoints.                         |
| `packages/api/src/lib/whatsapp-code-sender.ts`                                 | Meta Graph v25.0 booking_code authentication template, es_AR.                  |
| `apps/nextjs/src/lib/phone-proofs.ts`                                          | turno:phone-proofs localStorage, max 20 entries.                               |
| `apps/nextjs/src/app/[slug]/_components/booking-flow.tsx`                      | In-memory proof survives ordinary create retries; rejected proof is forgotten. |

## Business rules and limits

Rule anchors: `packages/api/src/modules/phone-verification/phone-verification.service.ts:87`, `packages/api/src/modules/phone-verification/phone-verification.service.ts:134`.

- Six numeric digits, including leading zeros. Code lifetime 600000 ms (10 minutes). At most 5 wrong attempts.
- At most 3 code reservations per phone in a rolling hour across accounts. Unconfirmed sends still count.
- Request endpoint: 10/IP/fixed hour; verify: 30/IP/fixed hour.
- Proof lifetime: 90 x 24 hours. Token: 32 random bytes; database stores SHA-256, not the bearer value. Codes use 16-byte random salt and 32-byte scrypt digest.
- Meta call abort signal: 10000 ms. Template body and URL button receive the code. Production requires both WhatsApp credentials. Development without them prints phone and code to the server console.
- Flag is read server-side. Demo exemption is based on resolved Clerk identity. Explicit code request (`RequestCode`) itself still sends for a non-demo caller if explicitly called while the flag is off; normal UI does not ask for it.

## Edge cases and failure handling

A confirmed provider rejection deletes only its reservation and preserves the previous code. Timeout/abort/network uncertainty keeps the reservation and returns success; delivery may have happened. Verification uses the latest unused row, so a retained older row is not a promise that every older message remains acceptable. Finalization DB failure after delivery propagates but leaves the reservation. Wrong-attempt errors are thrown after transaction commit. Missing/expired/foreign proof is rejected before booking availability/insertion. Corrupt or blocked browser local storage (`localStorage`) is ignored; in-memory proof still completes the booking. Unmet-prerequisite error (`PRECONDITION_FAILED`) clears the proof and requests a new code.

## Security and tenant isolation notes

The code store scopes rows to account + phone. The global count returns only an aggregate. A phone-key advisory lock serializes paid reservations and attempts across accounts. Proof is a reusable bearer credential: another person using the same browser storage can book with that phone until expiry/removal. Production logs redact the code, provider payload and all but the last three phone digits; development console fallback deliberately does not. Verification rows have no cleanup job here.

## Tests that cover it

- `packages/api/src/modules/phone-verification/__tests__/phone-verification.service.test.ts`
- `packages/api/src/modules/phone-verification/__tests__/phone-verification.repository.integration.test.ts`
- `packages/api/src/modules/phone-verification/__tests__/whatsapp-code-sender.test.ts`
- `apps/nextjs/src/lib/phone-proofs.test.ts`
- `apps/nextjs/src/app/[slug]/__tests__/booking-flow.test.tsx`

Tests are listed as coverage sources, not as a claim they were run for this documentation change.

## Related ADRs/docs

[Map](../map.md), [module API](../../packages/api/src/modules/phone-verification/README.md), [signup variant](onboarding.md), [waitlist](waitlist.md), [MVP ADR](../adr/0006-mvp-for-independent-barbers.md).
