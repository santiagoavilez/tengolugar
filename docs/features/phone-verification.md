# WhatsApp phone verification

## What it does

The client proves control of a WhatsApp number before booking or joining the waitlist when the server flag requires it. This browser can remember the proof for 90 days. It is not a customer login.

## Flow

1. `BookingFlow` or `WaitlistJoin` calls `publicBooking.requestCode`. The public service resolves the account from slug; the verification service reserves a code hash under a phone advisory lock.
2. The sender calls Meta outside the database transaction. On confirmed success, another locked transaction retires only previously captured unused code rows.
3. `publicBooking.verifyCode` calls `verifyCode`. The service checks the latest unused code, commits a wrong-attempt increment or consumes the valid code and inserts a proof hash.
4. `phone-proofs.ts` saves the returned bearer proof. `publicBooking.create` and `waitlist.join` validate account + normalized phone + proof hash + expiry on the server.

```mermaid
sequenceDiagram
  participant UI as BookingFlow
  participant API as Public booking
  participant V as Verification service
  participant DB as Postgres
  participant Meta
  UI->>API: requestCode(slug, phone)
  API->>V: requestCode(accountId, phone)
  V->>DB: Lock and reserve hash
  V->>Meta: Send booking_code
  V->>DB: Retire captured older rows
  UI->>API: verifyCode
  API->>V: Check code
  V->>DB: Consume code and store proof hash
  V-->>UI: proofToken and expiresAt
  UI->>API: create with proofToken
```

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
- Flag is read server-side. Demo exemption is based on resolved Clerk identity. RequestCode itself still sends for a non-demo caller if explicitly called while the flag is off; normal UI does not ask for it.

## Edge cases and failure handling

A confirmed provider rejection deletes only its reservation and preserves the previous code. Timeout/abort/network uncertainty keeps the reservation and returns success; delivery may have happened. Verification uses the latest unused row, so a retained older row is not a promise that every older message remains acceptable. Finalization DB failure after delivery propagates but leaves the reservation. Wrong-attempt errors are thrown after transaction commit. Missing/expired/foreign proof is rejected before booking availability/insertion. Corrupt or blocked localStorage is ignored; in-memory proof still completes the booking. PRECONDITION_FAILED clears the proof and requests a new code.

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
