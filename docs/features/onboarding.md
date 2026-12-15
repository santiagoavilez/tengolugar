# Onboarding and signup phone

## In plain words

After signing in, the barber sets up a photo, name, permanent public link, contact details and location, with an optional introduction. The form checks the link and asks for a WhatsApp code when required. A verified number can receive one free trial; reusing a claimed number still creates the business but leaves access suspended. Services and working hours are the next separate setup tasks, not automatic onboarding output.

## What it does

A signed-in barber creates an individual account and a permanent public link. Three steps collect profile, contact/location and a short presentation. When verification is enabled, a proven WhatsApp number determines whether that number still has a free trial.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Sign up or sign in"] --> B["Photo, name and permanent public link"]
B --> C{"Link and fields valid?"}
C -->|No| B
C -->|Yes| D["Contact, location and optional introduction"]
D --> E["Prove WhatsApp if required"]
E --> F{"Proof and submission accepted?"}
F -->|No| D
F -->|Yes| G{"Trial phone already claimed?"}
G -->|Yes when verification required| H["Account created with suspended access"]
G -->|No or verification not required| I["Open trial agenda"]
I --> J["Add services and working hours"]
```

### Implementation trace

1. Clerk sign-in supports signup and redirects to the agenda. The signed-in account query, `account.me`, returns no business for a new user, so the screen shows the three-step setup form.

2. The first step collects photo, name and permanent link with availability feedback. The second collects contact and location; the third collects an optional introduction and review. Photo upload is direct to Cloudinary using a server-signed owned image reference.

3. The phone-requirement query, `account.phoneCodeRequired`, determines whether code requests and verification are required. The account router reuses the verification service with a signup repository keyed by signed-in user and phone, not by a business that does not exist yet.

4. The setup action, `account.onboard`, validates proof, link and image ownership. Its transaction claims the phone trial when required, then creates the business and barber together; uniqueness failure rolls everything back.

5. Success reloads the account and opens the agenda. Services and weekly hours still need to be configured separately.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Onboarding form
  participant Router as Account router
  participant Service as Account service
  participant Repository as Account repository
  participant DB as Postgres
  participant Verify as Verification with signup storage
  participant Clerk as Clerk
  participant Photos as Cloudinary

UI->>Clerk: Sign up or sign in
UI->>Router: Read account and check link
Router->>Service: Signed-in user
Service->>Repository: Find account or slug
Repository->>DB: User lookup or unique slug check
UI->>Router: Request avatar signature
Router->>Service: Sign owned upload
Service-->>UI: Signed parameters
UI->>Photos: Direct upload
opt Phone verification required
  UI->>Router: Request and verify code
  Router->>Verify: Code service with signup repository
  Verify->>DB: User-owned code and proof through repository
  Verify-->>UI: Proof and advisory trial availability
end
UI->>Router: Submit profile
Router->>Service: Check fields, owned photo and proof
alt Invalid proof, image or reserved link
  Service-->>UI: Refuse
else Valid
  Service->>Repository: Onboard and claim trial if required
  Repository->>DB: Atomic trial claim, account and professional insert
  alt Duplicate owner or slug
    DB-->>UI: Rollback and conflict through layers
  else Saved
    Service-->>UI: Reload account and show agenda
  end
end
```

Source trace: `packages/api/src/modules/account/account.router.ts`, `packages/api/src/modules/account/account.service.ts`, `packages/api/src/modules/account/account.repository.ts`, `packages/api/src/modules/signup-phone/signup-phone.repository.ts`.

## Business setup lifecycle

This follows the account creation boundary, not a stored onboarding-status enum. Phone trial availability is advisory until the transaction claims it. Both outcomes create the professional profile, but only working access lets the barber proceed normally; see the access guide for later status changes.

```mermaid
stateDiagram-v2
state "Signed in without business" as Unset
state "Business with trial access" as Trial
state "Business with suspended access" as Suspended
Unset --> Unset: Invalid proof, photo, fields or unique conflict
Unset --> Trial: Successful setup and unused trial or verification bypass
Unset --> Suspended: Successful setup with already-claimed proven phone
```

| Transition                                            | Source evidence                                             |
| ----------------------------------------------------- | ----------------------------------------------------------- |
| Validation and uniqueness errors preserve unset state | `packages/api/src/modules/account/account.service.ts:92`    |
| Atomic trial or suspended account creation            | `packages/api/src/modules/account/account.repository.ts:66` |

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
- WhatsApp normalizes to `549` plus 10 digits. Leading country/zero/mobile prefixes are handled by Argentine phone normalization (`normalizeArgentineWhatsapp`), not arbitrary international-number support.
- Slugs are globally unique; reserved route names and demo are refused. Format/reserved checks avoid DB lookup. Availability feedback is not a uniqueness lock; submission still handles concurrent conflicts.
- Account kind is individual; default zone `America/Argentina/Buenos_Aires`, grid 30 minutes, default hold 30 minutes, cancellation window 0 hours. One individual account per Clerk owner.
- Signup verification reuses six digits, 10-minute expiry, 5 wrong attempts and 90-day hashed proof. Its separate signup-code table/lock counts at most 3 requests per phone/rolling hour across signup users; it is not a combined budget with public-booking code rows.
- Extra per-user fixed-hour limits: 5 signup code request (`requestPhoneCode`) and 20 signup code verification (`verifyPhoneCode`). Proof stays in form memory, never signup browser local storage (`localStorage`). Changing the normalized number discards it.
- A proven unused number claims one 14-day trial (`TRIAL_DAYS`, Pro limits). A reused number still creates the account, on a trial that ends now, so it starts on the Free plan (`docs/product/PRICING.md`). Preview advisory trial-availability flag (`trialAvailable`) is advisory; the transaction decides the winner.
- Flag off or demo skips requests/proof requirement and claims no global trial-phone claim table (`trial_phone`) row, allowing the normal trial. Direct signup code verification (`verifyPhoneCode`) still delegates verification; flag-off is not a synthetic proof response.

## Edge cases and failure handling

Invalid/foreign image prefix is invalid-request error (`BAD_REQUEST`). Duplicate owner/slug becomes conflict error (`CONFLICT`). Transaction failure leaves no orphan account or consumed trial claim. A failed required-flag load blocks progression for changed numbers; a refetch failure does not discard the last known flag. A late verify response for a number that changed is ignored by the hook. Profile edit verifies only a changed normalized phone and claims it without changing paid access. Basic profile update (`updateProfile`) does not accept WhatsApp, so number changes use editProfile.

## Security and tenant isolation notes

Clerk user id is supplied by protected context, not form input. Signup tables have no business ownership id (`accountId`) because the account does not yet exist: every row access filters Clerk user + phone, except a phone-only aggregate send count. A distinct `signup-phone-verification:` lock isolates this store from public verification. Global trial-phone claim table (`trial_phone`) is global anti-abuse state without an account FK and survives account deletion. Claim only follows proof validation when the flag is enabled; an unproven number must not consume another person's trial.

## Tests that cover it

- `packages/api/src/modules/account/__tests__/account.service.test.ts`
- `packages/api/src/modules/account/__tests__/signup-phone.service.test.ts`
- `packages/api/src/modules/account/__tests__/signup-phone.integration.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/onboarding-steps.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/signup-phone.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/profile-phone-gate.test.tsx`
- `apps/nextjs/e2e/onboarding.spec.ts`

## Related ADRs/docs

Later status changes and clock-derived working access are shown in [access and trial](access.md). The shared [verification code and proof lifecycles](phone-verification.md#verification-code-lifecycle) also apply to signup, with the separate user-owned store.

[Map](../map.md), [public-client verification](phone-verification.md), [photos/profile](profile-gallery.md), [access](access.md), [account ADR](../adr/0003-accounts-individual-and-shop.md), [MVP ADR](../adr/0006-mvp-for-independent-barbers.md).
