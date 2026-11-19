# Landing, help, installation and static pages

## In plain words

The landing explains the product and leads visitors to signup or the shared demo. A signed-in barber navigates between the agenda, clients, public-page settings and operating settings. Help explains sharing, notifications and installing the app; unsupported browsers receive instructions instead of an installation prompt. Legal pages are static, and the offline screen offers a way back after failed navigation rather than offline appointment editing.

## What it does

The landing explains the product and leads to signup or demo. The signed-in shell links agenda, clients, public-page settings and operational settings. Help explains sharing, notices and installation; offline and legal pages need no business API data.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Open landing"] --> B{"Learn, try demo or sign up?"}
B -->|Learn| C["Read pricing, questions and legal pages"]
B -->|Demo| D["Enter shared demo"]
B -->|Sign up| E["Sign in and open agenda"]
E --> F["Tabs for clients, public page and settings"]
F --> G["Read help or install app"]
G --> H{"Browser offers installation?"}
H -->|Yes| I["Accept or dismiss browser prompt"]
H -->|No| J["Follow device-specific help"]
K["Network navigation fails"] --> L["See offline page and retry"]
```

### Implementation trace

1. The shared page frame installs the identity and API providers, toast messages and redacted analytics. The landing itself composes static product sections and links rather than loading business records.

2. The trial signup link opens Clerk sign-in with signup enabled and then redirects to the agenda. Public and panel demo links enter the shared fictional business.

3. Settings and help screens load the signed-in account through the account query, `account.me`. Settings links to services, hours and help; help receives the public link and renders instructions without business mutations.

4. Installation actions use an available browser prompt or link to help. Browser notification helpers activate the service worker; a failed network navigation can show its cached offline screen, whose retry reloads the current page.

5. Terms and privacy render static legal text and configured contact details without a service, repository or database query.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Settings or help screen
  participant Router as Account router
  participant Service as Account service
  participant Repository as Account repository
  participant DB as Postgres
  participant Clerk as Clerk session
  participant Browser as Browser install and service worker

UI->>Clerk: Use signed-in session
UI->>Router: Read current account for settings or help
Router->>Service: Signed-in user
Service->>Repository: Find account and professional
Repository->>DB: Scoped context lookup
alt Loading fails
  Router-->>UI: Account load error
else No onboarded account
  Service-->>UI: Setup required
else Account found
  Service-->>UI: Settings or help with public link
end
UI->>Browser: Request installation if prompt available
alt Supported prompt
  Browser-->>UI: Accepted or dismissed
else No prompt or unsupported
  UI->>UI: Link to help
end
Note over UI,DB: Landing and legal pages need no business API call
Note over UI,Browser: Offline fallback is not an offline booking writer
```

Source trace: `packages/api/src/modules/account/account.router.ts`, `packages/api/src/modules/account/account.service.ts`, `packages/api/src/modules/account/account.repository.ts`.

## Key files

| File                                                                     | Role                                                                      |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| `apps/nextjs/src/app/layout.tsx`                                         | Providers, theme/font, metadata and telemetry composition.                |
| `apps/nextjs/src/app/page.tsx`                                           | Landing sections and server flag-dependent promises.                      |
| `apps/nextjs/src/lib/site.ts`                                            | Product/contact/pricing copy data.                                        |
| `apps/nextjs/src/app/agenda/_components/agenda-nav.tsx`                  | Four destination tabs.                                                    |
| `apps/nextjs/src/app/agenda/_components/settings/settings-container.tsx` | SettingsHub and Clerk sign-out.                                           |
| `apps/nextjs/src/app/agenda/_components/help/help-content.tsx`           | Sharing, push and install instructions.                                   |
| `apps/nextjs/src/app/agenda/_components/install/install-button.tsx`      | Prompt or help fallback.                                                  |
| `apps/nextjs/src/lib/use-install-prompt.ts`                              | Captures browser's beforeinstallprompt.                                   |
| `apps/nextjs/src/lib/install-notice.ts`                                  | Device-local seven-day dismissal.                                         |
| `apps/nextjs/src/lib/push.ts`                                            | Browser support and bounded worker readiness.                             |
| `apps/nextjs/public/sw.js`                                               | Offline navigation fallback, push display and same-origin click handling. |
| `apps/nextjs/src/app/_components/legal-page.tsx`                         | Static legal shell/contact.                                               |
| `apps/nextjs/src/app/_components/vercel-insights.tsx`                    | Analytics and SpeedInsights URL filters.                                  |
| `apps/nextjs/src/middleware.ts`                                          | Private-by-default routes and explicit public allow-list.                 |

## Business rules and limits

Rule anchors: `apps/nextjs/src/lib/install-notice.ts:2`, `apps/nextjs/src/lib/push.ts:8`.

- Manifest starts at `/agenda`. The worker caches only `/offline`, not client/agenda data. It is not an offline booking system.
- iPhone/iPad browser tabs report needs-install for push. Other support depends on browser background-worker API (`ServiceWorker`), browser push-registration API (`PushManager`) and browser notification API (`Notification`) APIs. Worker readiness waits at most 10000 ms after registration.
- Install-notice dismissal uses browser local storage (`localStorage`) key turno:install-notice for 7 x 24 hours. Missing/broken storage can show it again. The notice targets non-demo onboarded accounts in an iOS browser tab.
- Install prompt is one-use; unavailable/dismissed prompt routes to `/agenda/ayuda#help-install`. Installed state hides installation control (`InstallButton`).
- Landing WhatsApp promises follow the server WHATSAPP_BOOKING_CODE flag at build time. Changing it requires a rebuild/redeploy to change static copy. Testimonials render only when the explicit entries array is nonempty.
- Privacy/terms content describes policy; it is not proof of an automated account-deletion endpoint. The terms tell users to request deletion by contact email.

## Edge cases and failure handling

Loading indicator (`PageLoader`) handles account waits; inline error messages handle failed account queries. Public-link copy and open controls (`PublicLinkActions`) has copy/open controls. Offline Retry reloads the page; it does not replay writes. Malformed push payloads are ignored. Push click uses only same-origin URLs, otherwise agenda. If focus/navigation fails it opens a new window. Missing install APIs fall back to human instructions.

## Security and tenant isolation notes

Middleware protects unlisted paths, but public tRPC still authorizes per procedure. Static public pages do not read private account data. Shared shell account requests are protected. Vercel URL filters redact private reservation paths before telemetry. Sentry uses a separate scrubbing path; see the system map's service wiring. The offline cache contains no stored booking responses.

Unverified: legal text is documented as source content, not legally reviewed; live analytics dashboards and physical-device installation were not checked.

## Tests that cover it

- `apps/nextjs/src/app/_components/landing/__tests__/landing.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/help-page.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/install-button.test.tsx`
- `apps/nextjs/src/app/agenda/__tests__/install-notice.test.tsx`
- `apps/nextjs/src/__tests__/offline-page.test.tsx`
- `apps/nextjs/src/__tests__/legal-pages.test.tsx`
- `apps/nextjs/src/__tests__/sw-push.test.ts`
- `apps/nextjs/src/lib/__tests__/analytics-url.test.ts`

## Related ADRs/docs

Installation and offline navigation do not add a business entity lifecycle. Notification registrations have their own [device lifecycles](reminders-notifications.md#barber-push-subscription-lifecycle).

[Map](../map.md), [web guidance](../../apps/nextjs/CLAUDE.md), [profile/share kit](profile-gallery.md), [notifications](reminders-notifications.md), [demo](demo.md), [MVP ADR](../adr/0006-mvp-for-independent-barbers.md).
