# Landing, help, installation and static pages

## What it does

The landing explains the product and leads to signup or demo. The signed-in shell links agenda, clients, public-page settings and operational settings. Help explains sharing, notices and installation; offline and legal pages need no business API data.

## Flow

1. RootLayout wraps pages in ClerkProvider and TRPCReactProvider, plus Navbar, Toaster and VercelInsights. HomePage composes LandingHeader, Hero, Pains, example screenshots, CostCalculator, Pricing, Faq and About.
2. Trial CTA goes to `/sign-in?prueba=1`; Clerk SignIn supports signup and redirects to agenda. Demo links open `/demo` and `/probar`.
3. `/agenda/ajustes` -> SettingsContainer -> useOnboardedAccount -> `account.me` -> account service/repository -> account/professional. SettingsHub links services, schedule and help; sign-out returns home.
4. `/agenda/ayuda` -> HelpContainer -> the same account lookup, then HelpContent receives slug/public link. The content itself only renders instructions and links, not API mutations.
5. Agenda layout mounts InstallButton and InstallNoticeContainer. InstallButton invokes an available browser install prompt or links to help. Browser push helpers register sw.js and wait for activation. Failed network navigation uses the cached offline page.
6. `/terminos` and `/privacidad` render LegalPage from static text and SITE contact values. No service/repository/table operation exists for these pages.

```mermaid
flowchart TD
  Landing[HomePage] --> Signup[Clerk sign-in / signup]
  Landing --> Demo[Public and panel demo]
  Signup --> Agenda[Agenda shell]
  Agenda --> Tabs[Agenda / Clients / My page / Settings]
  Tabs --> Help[HelpContainer]
  Help --> Me[account.me]
  Me --> DB[(account / professional)]
  Agenda --> Install[InstallButton / InstallNotice]
  Install --> SW[Service worker]
  SW --> Offline[Offline fallback on failed navigation]
  Landing --> Legal[Static legal pages]
```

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
- iPhone/iPad browser tabs report needs-install for push. Other support depends on ServiceWorker, PushManager and Notification APIs. Worker readiness waits at most 10000 ms after registration.
- Install-notice dismissal uses localStorage key turno:install-notice for 7 x 24 hours. Missing/broken storage can show it again. The notice targets non-demo onboarded accounts in an iOS browser tab.
- Install prompt is one-use; unavailable/dismissed prompt routes to `/agenda/ayuda#help-install`. Installed state hides InstallButton.
- Landing WhatsApp promises follow the server WHATSAPP_BOOKING_CODE flag at build time. Changing it requires a rebuild/redeploy to change static copy. Testimonials render only when the explicit entries array is nonempty.
- Privacy/terms content describes policy; it is not proof of an automated account-deletion endpoint. The terms tell users to request deletion by contact email.

## Edge cases and failure handling

PageLoader handles account waits; inline error messages handle failed account queries. PublicLinkActions has copy/open controls. Offline Retry reloads the page; it does not replay writes. Malformed push payloads are ignored. Push click uses only same-origin URLs, otherwise agenda. If focus/navigation fails it opens a new window. Missing install APIs fall back to human instructions.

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

[Map](../map.md), [web guidance](../../apps/nextjs/CLAUDE.md), [profile/share kit](profile-gallery.md), [notifications](reminders-notifications.md), [demo](demo.md), [MVP ADR](../adr/0006-mvp-for-independent-barbers.md).
