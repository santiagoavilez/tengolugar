# Phone verification module

Reusable WhatsApp code/proof service. Public client booking uses account-owned storage. Signup reuses the same service with Clerk-user-owned storage. The module itself has no tRPC router; account/public-booking expose the methods with their own authorization and rate limits.

Read [API conventions](../../../CLAUDE.md), [client verification guide](../../../../../docs/features/phone-verification.md) and [signup guide](../../../../../docs/features/onboarding.md).

## Component wiring

One verification service works with two alternative stores. Public booking selects account-owned rows; account signup selects Clerk-user-owned rows before a business exists. Neither consumer can exchange proofs with the other store. The module has no router of its own.

```mermaid
flowchart TB
  Public["Public booking router"] --> S["Phone verification service instance"]
  Account["Account router"] --> SignupS["Phone verification service instance for signup"]
  S --> RPort["PhoneVerificationRepository and transaction-scoped PhoneVerificationStore"]
  SignupS --> RPort
  RPort --> PublicRepo["Phone verification repository: account and phone"]
  RPort --> SignupRepo["Signup phone repository: Clerk user and phone"]
  PublicRepo --> DB["Postgres"]
  SignupRepo --> DB
  S --> SendPort["WhatsAppCodeSender"]
  SignupS --> SendPort
  SendPort --> Adapter["whatsAppCodeSender adapter"]
  Adapter --> Meta["Meta WhatsApp; development console fallback without credentials"]
  Inputs["Injected now, generateCode and generateToken; clock and crypto defaults"] --> S
  Inputs --> SignupS
```

The two outgoing repository arrows represent alternatives chosen at construction, not fallback queries. Evidence: `packages/api/src/modules/phone-verification/phone-verification.service.ts`, `packages/api/src/modules/phone-verification/phone-verification.repository.ts`, `packages/api/src/modules/signup-phone/signup-phone.repository.ts`, `packages/api/src/modules/account/account.router.ts`, `packages/api/src/modules/public-booking/public-booking.router.ts`, `packages/api/src/lib/whatsapp-code-sender.ts`.

## Service public API

Factory: `createPhoneVerificationService` in `packages/api/src/modules/phone-verification/phone-verification.service.ts`. Inputs are normalized/validated at the consuming router boundary.

| Function                                | Guarantee                                                                                                                                                                                                                                                  |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| requestCode(ownerId, phone)             | Under phone lock, enforces at most 3 reservations/rolling hour and stores a salted code hash with 10-minute expiry. Sends outside the transaction. Returns expiresAt, never code.                                                                          |
| verifyCode(ownerId, phone, code)        | Locks latest unused row, checks expiry/five-attempt cap and constant-time scrypt digest. Wrong-attempt increment commits before BAD_REQUEST. Valid code is consumed once and a 90-day proof inserted in the same transaction. Returns raw proofToken once. |
| isVerified(ownerId, phone, proofToken?) | Missing token gives false. Otherwise hashes token and checks owner/phone/hash with expiry strictly greater than now. Does not consume reusable proof.                                                                                                      |

The service port calls its owner argument accountId; signup adapter deliberately interprets it as Clerk user id. Proofs from the two stores are not interchangeable.

## Ports

| Port/dependency                           | Contract                                                                                                                                                 |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PhoneVerificationRepository.withPhoneLock | Transaction-scoped serialized work with PhoneVerificationStore; must commit returned refusal state before service throws.                                |
| PhoneVerificationStore                    | countRequests, reserveCode, retireCodes, deleteCode, latestCode, incrementAttempts, consumeCode and insertProof. Reservation returns earlier unused ids. |
| PhoneVerificationRepository.findProof     | Owner/phone/hash/expiry check.                                                                                                                           |
| WhatsAppCodeSender.sendCode               | Resolve on confirmed success; throw DeliveryUnconfirmedError for uncertain delivery, another error for definite rejection.                               |
| now / generateCode / generateToken        | Injectable clock and randomness; production defaults use node:crypto.                                                                                    |

Adapters: `packages/api/src/modules/phone-verification/phone-verification.repository.ts`, `packages/api/src/modules/signup-phone/signup-phone.repository.ts`, `packages/api/src/lib/whatsapp-code-sender.ts`.

## Invariants and non-atomic delivery window

- Default code is six digits from randomInt(0,1000000), padded with zeros. Hash is random 16-byte salt plus 32-byte scrypt digest. Proof is randomBytes(32) base64url; storage is SHA-256 only.
- Code expiry is 600000 ms from reservation; wrong attempts cap at 5. Proof expiry is 90 x 24 x 3600000 ms from successful verification.
- Public repository serializes by `phone-verification:{phone}` across accounts; signup uses `signup-phone-verification:{phone}` across signup users. Their tables/counts are separate. Row access stays owner+phone; global count exposes no rows.
- Reserve first; send without holding DB lock; retire only previous ids captured by that reservation after success. Out-of-order completion cannot retire a newer reservation.
- Definite sender failure deletes only its reservation in another locked transaction, restoring that budget slot and preserving previous rows. Cleanup/storage failure may still propagate.
- Unconfirmed delivery keeps its reservation/budget and older rows; request returns success so the client can try the code. verifyCode still selects the newest unused row, not any matching historical code.
- If delivery succeeds but retirement storage fails, the request errors while its committed code remains verifiable and counted. No automatic resend/distributed exactly-once promise.
- The service does not own feature-flag/demo exemption. Its consumers decide whether proof is required; the server rechecks proof before booking/waitlist/onboarding writes.
- No code/proof retention purge is implemented here. IP/user fixed-hour limits belong to rate-limit middleware, not this service.

## Evidence

- `packages/api/src/modules/phone-verification/__tests__/phone-verification.service.test.ts`
- `packages/api/src/modules/phone-verification/__tests__/phone-verification.repository.integration.test.ts`
- `packages/api/src/modules/phone-verification/__tests__/whatsapp-code-sender.test.ts`
- `packages/api/src/modules/account/__tests__/signup-phone.integration.test.ts`
