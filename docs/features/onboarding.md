# Onboarding and signup phone

## What it does

A signed-in barber creates an individual account and a permanent public link. Three steps collect profile, contact/location and a short presentation. When verification is enabled, a proven WhatsApp number determines whether that number still has a free trial.

## Flow

1. Clerk SignIn on `/sign-in` supports signup in the same component and redirects to `/agenda`. AgendaContainer calls `account.me`; null renders OnboardingForm.
2. ProfileStep collects avatar/name/slug. Debounced slug feedback calls `account.checkSlug`; avatar uses a signed direct upload. ContactStep collects WhatsApp, address, city/province and optional place name. AboutStep collects optional bio and review.
3. usePhoneCodePort reads `account.phoneCodeRequired`. SignupPhoneVerification requests/verifies through `account.requestPhoneCode`/`verifyPhoneCode`.
4. Account router injects the phone-verification service with createSignupPhoneRepository. It writes signup_phone_code/proof keyed by Clerk user + phone, before an account exists. Verify response includes `trialAvailable` from trial_phone.
5. `account.onboard` validates slug, owned image prefix and required proof. Account repository transaction claims trial_phone if verification is required, inserts account then professional. Unique failure rolls back all three.
6. On success the container refetches `account.me` and shows the agenda. Services and weekly hours are configured separately; onboarding does not create them.

```mermaid
flowchart TD
  Clerk[Clerk sign-in / signup] --> Me[account.me]
  Me --> Steps[Profile / Contact / About]
  Steps --> Code[account.requestPhoneCode / verifyPhoneCode]
  Code --> Verification[Shared verification service]
  Verification --> Signup[(signup_phone_code / signup_phone_proof)]
  Steps --> Submit[account.onboard]
  Submit --> Check[Proof and owned photo checks]
  Check --> Tx[Onboarding transaction]
  Tx --> Claim[(trial_phone claim)]
  Tx --> Account[(account)]
  Tx --> Pro[(professional)]
```

## Key files

| File                                                                    | Role                                                                  |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `apps/nextjs/src/app/sign-in/[[...sign-in]]/page.tsx`                   | Clerk withSignUp and trial wording.                                   |
| `apps/nextjs/src/app/agenda/_components/agenda-container.tsx`           | Chooses onboarding; wires slug, upload, phone and submit ports.       |
| `apps/nextjs/src/app/agenda/_components/onboarding-form.tsx`            | Multi-step navigation and validation.                                 |
| `apps/nextjs/src/app/agenda/_components/onboarding/onboarding-steps.ts` | Exact three steps and field ownership.                                |
| `apps/nextjs/src/components/use-phone-code-port.ts`                     | Server-required flag and account verification calls.                  |
| `apps/nextjs/src/components/use-signup-phone.ts`                        | In-memory proof, number-change reset and blocking state.              |
| `packages/api/src/modules/account/account.service.ts`                   | Signup proof, slug/prefix rules and trial availability response.      |
| `packages/api/src/modules/account/account.repository.ts`                | Atomic claim/account/professional creation.                           |
| `packages/api/src/modules/signup-phone/signup-phone.repository.ts`      | Clerk-user-owned implementation of verification storage port.         |
| `packages/db/src/onboarding-rules.ts`                                   | Slug normalization/reservations and Argentine WhatsApp normalization. |
| `packages/db/src/schemas.ts`                                            | Required fields and sizes.                                            |

## Business rules and limits

Rule anchors: `packages/api/src/modules/account/account.repository.ts:66`, `packages/api/src/modules/signup-phone/signup-phone.repository.ts:22`.

- Required: avatar public id, name (1-255), slug (1-40, lowercase a-z/digits/hyphens), normalized WhatsApp, address (5-500), city (1-120) and one of the 24 configured province/jurisdiction names. Optional place name max 255, bio max 280.
- WhatsApp normalizes to `549` plus 10 digits. Leading country/zero/mobile prefixes are handled by normalizeArgentineWhatsapp, not arbitrary international-number support.
- Slugs are globally unique; reserved route names and demo are refused. Format/reserved checks avoid DB lookup. Availability feedback is not a uniqueness lock; submission still handles concurrent conflicts.
- Account kind is individual; default zone `America/Argentina/Buenos_Aires`, grid 30 minutes, default hold 30 minutes, cancellation window 0 hours. One individual account per Clerk owner.
- Signup verification reuses six digits, 10-minute expiry, 5 wrong attempts and 90-day hashed proof. Its separate signup-code table/lock counts at most 3 requests per phone/rolling hour across signup users; it is not a combined budget with public-booking code rows.
- Extra per-user fixed-hour limits: 5 requestPhoneCode and 20 verifyPhoneCode. Proof stays in form memory, never signup localStorage. Changing the normalized number discards it.
- A proven unused number claims one 30-day trial. Reused number still creates the account, but suspended with accessUntil = now. Preview trialAvailable is advisory; the transaction decides the winner.
- Flag off or demo skips requests/proof requirement and claims no trial_phone row, allowing the normal trial. Direct verifyPhoneCode still delegates verification; flag-off is not a synthetic proof response.

## Edge cases and failure handling

Invalid/foreign image prefix is BAD_REQUEST. Duplicate owner/slug becomes CONFLICT. Transaction failure leaves no orphan account or consumed trial claim. A failed required-flag load blocks progression for changed numbers; a refetch failure does not discard the last known flag. A late verify response for a number that changed is ignored by the hook. Profile edit verifies only a changed normalized phone and claims it without changing paid access. updateProfile does not accept WhatsApp, so number changes use editProfile.

## Security and tenant isolation notes

Clerk user id is supplied by protected context, not form input. Signup tables have no accountId because the account does not yet exist: every row access filters Clerk user + phone, except a phone-only aggregate send count. A distinct `signup-phone-verification:` lock isolates this store from public verification. trial_phone is global anti-abuse state without an account FK and survives account deletion. Claim only follows proof validation when the flag is enabled; an unproven number must not consume another person's trial.

## Tests that cover it

- `packages/api/src/modules/account/__tests__/account.service.test.ts`
- `packages/api/src/modules/account/__tests__/signup-phone.service.test.ts`
- `packages/api/src/modules/account/__tests__/signup-phone.integration.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/onboarding-steps.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/signup-phone.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/profile-phone-gate.test.tsx`
- `apps/nextjs/e2e/onboarding.spec.ts`

## Related ADRs/docs

[Map](../map.md), [public-client verification](phone-verification.md), [photos/profile](profile-gallery.md), [access](access.md), [account ADR](../adr/0003-accounts-individual-and-shop.md), [MVP ADR](../adr/0006-mvp-for-independent-barbers.md).
