# apps/nextjs

Web app (Next.js 15 App Router) and PWA for owners, barbers and, later, customers. Clerk, the tRPC client, a home page, sign-in, `/agenda` (onboarding and profile), offline page and PWA assets.

Code principles (SOLID, KISS, YAGNI, DRY): see the root `CLAUDE.md`, section "Code principles".

## Structure

```
src/
  env.ts                 # t3-env validation (skipped when CI is set or during lint)
  middleware.ts          # Clerk middleware, PRIVATE BY DEFAULT
  trpc/                  # query-client.ts, react.tsx (client provider), server.tsx (RSC helpers)
  app/
    layout.tsx           # ClerkProvider + tRPC provider + Toaster
    page.tsx             # public landing composition + data (ADR 0006); sections in _components/landing/, CTA -> /sign-in
    probar/              # PUBLIC demo panel entry: DemoEntry signs in as the demo barber with a Clerk ticket (`demo.startSession`), never replacing an open session
    terminos/, privacidad/  # PUBLIC terms and privacy (Ley 25.326 notices), shell in _components/legal-page.tsx
    sign-in/[[...sign-in]]/page.tsx  # <SignIn withSignUp>: the only auth page; a new user (Google or email) signs up here, no /sign-up route
    agenda/              # signed-in barber area (private via middleware)
      page.tsx           # server shell, renders the container
      _components/       # agenda-container (data), onboarding-form (stepper shell), photo-upload, profile-summary (presentational)
        onboarding/      # onboarding-steps.ts (step config), one component per step, use-slug-availability, field, step-progress
    [slug]/              # PUBLIC barber booking page (page, not-found, _components: barber-header, pickers, client-form, booking-flow, my-bookings)
    reserva/[token]/     # PUBLIC client booking view, cancel and reschedule (noindex); `?nuevo=1` shows the "¡Listo!" confirmation
    offline/page.tsx     # shown by the service worker when navigation fails
    api/trpc/[trpc]/route.ts
  lib/                   # site.ts (product name, legal owner and contact email: change them only there), cloudinary.ts (delivery URL builder), use-debounced-value.ts, use-multi-step-form.ts (generic step navigation), trpc-error.ts (`errorMessage`: readable Spanish text for a tRPC error; use it instead of `error.message`, which is serialized zod issues for input-validation failures)
  test/setup.ts          # jsdom setup, next/navigation and Clerk mocks
public/manifest.json     # PWA manifest (start_url /agenda)
public/sw.js             # service worker: offline fallback ONLY
public/icons/            # placeholder icons
```

## Commands

```bash
pnpm --filter @acme/nextjs dev        # needs ../../.env (copy .env.example)
pnpm --filter @acme/nextjs build
pnpm --filter @acme/nextjs test
pnpm --filter @acme/nextjs typecheck
```

## Conventions

- Middleware is private by default: a new route is protected unless added to `isPublicRoute` in `src/middleware.ts` or matched by `isPublicBookingPath` (`src/lib/public-routes.ts`). Static public pages (`/`, `/terminos`, `/privacidad`, `/offline`, `/probar`) are listed in `isPublicRoute`. Public customer-facing pages, on purpose: `/{slug}` (barber booking page; one segment that is a valid, non-reserved slug) and `/reserva/{token}` (a client's own booking; noindex, no-referrer). Every other top-level route MUST be in `RESERVED_SLUGS` (`@acme/db`): `src/__tests__/public-routes.test.ts` scans `src/app` and fails otherwise.
- Public pages (`/{slug}`, `/reserva/{token}`): the server page loads the barber through `createCaller` (404 for unknown), passes plain data to client containers (`BookingFlow`, `ReservationContainer`) that talk to `publicBooking.*` only. Times are always in the account timezone with the `Intl` helpers, never the browser's.
- `/{slug}` layout (mockup A, `odd/tasks/public-page-redesign.md`): photo + sheet (`BarberHeader`: `StatusChip` "Abierto ahora · Cierra a las 20:00" / "Cerrado · Abre mañana 9:00", name, bio, "Desde $X" = cheapest active service), then `GalleryStrip` ("Trabajos": the barber's photos as a horizontal snap strip, nothing without photos), `#reservar` (`MyBookings` + `BookingFlow`), `PlaceSection` (client `PublicMap` with Maps JavaScript + Geocoding, one advanced marker, shared `lib/maps/google-maps.ts` loader; optional public API key and cloud-styled map ID injected by the server page, plus "Cómo llegar"; without either only location/directions render; cloud styling owns hidden POIs/transit, setup: `docs/google-maps-setup.md`), `HoursSection`, and the fixed `BookingBar` (WhatsApp + "Elegir día y hora" to `#reservar`). The status comes computed from `publicBooking.profile`; the page only words it (`lib/public-page.ts`, account zone, `now` taken once per request).
- A successful booking navigates to `/reserva/{token}?nuevo=1`, where `ReservationContainer` renders `Confirmation` (`app/_components/`) from `publicBooking.get` while the booking is upcoming. Never keep the confirmation in React state only: a reload or "back" lost it, and with it the only link to cancel.
- "Tus turnos" (no client accounts): `/reserva/{token}` saves `{ token, slug }` of an upcoming booking in localStorage (`lib/my-bookings.ts`, key `turno:my-bookings`, max 20, corrupt data ignored); `MyBookings` on `/{slug}` lists this browser's upcoming bookings with that barber and forgets the ones that are cancelled, past or NOT_FOUND (a failed load stays), using `isUpcoming` (a booking inside the cancellation window still shows); it forgets only on `isUpcoming === false`, so an answer without the field (an older server during a deploy) never wipes the list. Only that browser sees them.
- Reschedule and cancellation window: `/reserva/{token}` shows "Reprogramar" while `canReschedule`; `ReschedulePanel` reuses `DayPicker`/`SlotGrid` from `[slug]/_components/pickers.tsx` over `publicBooking.rescheduleSlots`, and confirms with `publicBooking.reschedule` (same token, so the page just refetches). With a window set it says "Podés cancelar o reprogramar hasta N h antes del turno.", warns under the grid when the picked time already falls inside the window (the client could not change it again; the server still decides), and, inside it, hides both actions and points to the barber's WhatsApp. The barber picks the window in `/agenda/horarios` (`schedule/cancellation-window.tsx`, `account.updateSettings`, saved on change).
- The bottom navigation has four tabs: Agenda (`CalendarIcon`, day/week), Clientes (`UsersIcon`), Mi página (`GlobeIcon`, what clients see), and Ajustes (`SettingsIcon`, how the barber operates). `/agenda/pagina` is a private hub (`page-hub/page-container.tsx`, `account.me`) with the profile card, Fotos row (`PAGE_SECTIONS`) and public-link copy/open actions. `/agenda/perfil` and `/agenda/fotos` keep their URLs, return to Mi página and keep that tab active. Ajustes contains Servicios, Horarios y días libres, Ayuda, and account actions; services, hours and help keep Ajustes active.
- `/agenda/ayuda` (Ajustes > "Ayuda"): `help/help-container.tsx` (`account.me`) and `help/help-content.tsx` with three guides: share the link (reuses `PublicLinkActions` and `linkHost`), turn on notices (links to `/agenda/notificaciones`; iPhone installs first), and install the app (Android/Chrome, iPhone/Safari). Static copy, no API.
- `/agenda/fotos` (Mi página > "Fotos"): `gallery/gallery-container.tsx` (`gallery.*`, invalidates `trpc.gallery.pathFilter()`) uploads with its own `gallery-picker.tsx` on `useSignedUpload` (signed by `gallery.signUpload`) and saves with `gallery.add`; `gallery-grid.tsx` shows "N de 12" and a 3-column grid with "Borrar foto". The upload control hides at 12 (the API enforces the cap).
- `/agenda/clientes` client record: a "Buscar por nombre o WhatsApp" box filters `booking.clients` in the browser (case- and accent-insensitive name, or digits of the WhatsApp; no request per keystroke). Tapping a client opens a sheet (`clients/client-record-container.tsx` + `client-record.tsx`, `clients.record` / `clients.saveNote` with the list row's opaque `key`): WhatsApp link, one note (1000 characters, saved with "Guardar nota", empty clears it) and the visit history at booked prices, where a confirmed visit already started reads "Sin marcar" and a future one "Próximo" (`now` passed by the container).
- `/agenda`: the container (`agenda-container.tsx`) owns data (`account.me`, `account.onboard`) and passes props to presentational components. No account -> onboarding form; account -> profile summary.
- Income (`IncomeSummary`: Clientes, Esperado, Cobrado): the day view shows the day's (`booking.day` `summary`, "Resumen del día"), the week view the sum of its seven days ("Resumen de la semana"), and `AgendaViews` shows the month of the date on screen above the Día/Semana switch (`MonthSummary`, `booking.incomeSummary`, "Resumen del mes"). Each appears only when its period has appointments. After a booking changes, refresh with `useRefreshAgenda()` (day queries + income summaries), never by invalidating `booking.day` alone. Amounts are the booked prices (see `packages/api/CLAUDE.md`, "Booked price").
- `/agenda` with an account renders `AgendaViews`: a "Día | Semana" switch (`?vista=semana`, `?fecha=` kept both ways). The week (`week/week-agenda-container.tsx`) runs the seven `booking.day` queries of the week that holds `?fecha=` (Monday to Sunday; batched, same cache as the day view) and draws `WeekGrid`, an occupancy map with no text in the cells: bookings and blocks filled, free time empty, closed time striped, and each day's occupancy (`lib/agenda-week.ts`: busy minutes over `openRanges` minutes) under its header, which links to the day view. Only free gaps from the next step after now and at least as long as the shortest active service are tappable; a tap opens the day view's `CreateDialog` at the tapped time rounded down to the step.
- Onboarding is three steps (profile, contact and location, about + review) over ONE React Hook Form instance validated by `zodResolver(OnboardSchema)` (Spanish messages live in the shared schema; `z.input` is the form type, `z.output` the submitted one, e.g. normalized WhatsApp). Steps are declared in `onboarding/onboarding-steps.ts` (`id`, `title`, `description`, `fields`, `Component`); the generic `useMultiStepForm` only navigates and asks `validate(fields)` before "Siguiente", so it validates just the current step. Add a field: schema + one step `fields` + that step component (a test fails until every schema field belongs to exactly one step). Add a step: one config entry + one component. Back keeps values; submit exists only on the last step; the step heading gets focus on every change.
- Link and slug: it auto-follows the name (`slugify`) until the barber edits it. `useSlugAvailability` debounces the slug (400 ms) and reports it through `onSlugSettled`; the container runs `account.checkSlug` and passes the verdict back as `slugCheck`; an unavailable verdict becomes an RHF field error plus a toast, and step 1 cannot be left while checking or unavailable. A server `CONFLICT` (taken link) sends the user back to step 1 with the message on the link field; other server errors are shown as-is on the last step.
- Uploads: the browser -> Cloudinary upload is a reusable service, never a component's job. `lib/uploads/cloudinary-upload.ts` (no React: `SignedUpload`, `imageProblem` = image and <= 5 MB, `uploadSigned`) and `lib/uploads/use-signed-upload.ts` (`useSignedUpload({ sign, onUploaded })`: status, validation and failure toasts). A picker only draws UI on top of the hook and passes the server's `sign*Upload` mutation; the server side is `PhotoUploadsPort` (`packages/api`), one Cloudinary folder per `kind`. A new upload use = a new `kind` + a sign procedure + a picker, nothing else.
- Photo: `PhotoUpload` is the round profile-photo picker on `useSignedUpload`, signed by `account.signPhotoUpload`. Delivery goes through `photoUrl()` (face-centred, `f_auto`, `q_auto`) using the public `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`. Never put the API secret in client code. Follow this split for new screens.
- Read environment variables only through `~/env` (lint enforces it; `process.env` is allowed only in `env.ts`).
- Server data: prefetch in Server Components with `~/trpc/server`, consume in Client Components with `useTRPC`. Components stay presentational; data and logic belong to `packages/api`.
- Cache invalidation after a mutation (tRPC v11): invalidate with `trpc.<module>.pathFilter()` (every query of the module) or the exact key of the query you used. `trpc.x.list.queryKey()` is the key of a PLAIN query and does NOT match an infinite query (`infiniteQueryOptions`), whose key carries `type: "infinite"`; use `trpc.x.list.infiniteQueryKey()` or `pathFilter()` for those. Getting it wrong is silent: the mutation succeeds, other queries refresh, and the infinite list keeps stale rows (the notifications page did, caught by e2e).
- UI primitives come from `@acme/ui`. Icons come from `lucide-react` only (`*Icon` names); inside `Button` they get `size-4` from the button, elsewhere give them a size class (`size-4`/`size-5`), since the default is 24px. UI copy is Spanish (Argentina); code and comments are English.
- The service worker only provides the offline fallback. Do not add data caching or push without an ADR.

## Push notifications (PWA)

- `public/sw.js` shows a `{ title, body, url }` push and, on tap, focuses an open window of the app (or opens one) at `url`; a url outside the app falls back to `/agenda`. `src/__tests__/sw-push.test.ts` runs the real file against a fake worker scope.
- `lib/use-push-notifications.ts`: `usePushNotifications` (status, enable, disable) backs the card in `/agenda/perfil` (`push-settings` + its container). `usePushResync` is mounted on every `/agenda` page by `app/agenda/layout.tsx` (`PushSync`); it re-registers the browser's current subscription, so an endpoint the browser rotated is picked up the next time the barber opens the app.
- Those hooks register `/sw.js`. Before them nothing registered it, so the offline fallback was never active.
- The VAPID public key comes from `push.publicKey` (API), never from a `NEXT_PUBLIC_` variable or a hardcoded fallback. iPhone (Safari) only gets push from the app added to the home screen: `lib/push.ts` reports that as `needs-install`.
- Install button: `app/agenda/layout.tsx` mounts `InstallButton` (`_components/install/`), a floating "Instalar app" above the bottom tabs on every agenda screen until the app runs installed (`display-mode: standalone`) or fires `appinstalled`. `lib/use-install-prompt.ts` captures Chromium's `beforeinstallprompt` at module load (Chrome fires it early, once per page load), cancels the browser's own popup and opens it on tap. The event works once: after a dismissal, and on browsers without it (iPhone Safari, Firefox), the button links to the guide in `/agenda/ayuda#help-install`, so the barber can always install.
- Install notice: the layout also mounts `InstallNoticeContainer`, a dialog that opens on its own only in an iPhone browser tab (`pushSupport` says `needs-install`) of a barber with a non-demo account, saying notices need the installed app. Android and desktop get push without installing, so they never see it. "Entendido" or closing stores the time in localStorage (`lib/install-notice.ts`, key `turno:install-notice`) and it stays hidden on that device for 7 days; localStorage, not sessionStorage, because every iPhone visit from a link starts a new session.
- Get the registration only through `pushRegistration()` (`lib/push.ts`), never `serviceWorker.register()` alone: on a first visit `register()` resolves while the worker is still installing and `pushManager.subscribe` rejects with "no active Service Worker". It waits for `serviceWorker.ready` and rejects after 10 s, since `ready` never rejects when the install fails. Only tRPC errors show their own message; browser errors (DOMException) show a Spanish fallback.

## Notification history

- `NotificationBell` (`agenda/_components/notifications/`) sits in the agenda top bar: once push notices are on it replaces the push button, otherwise both show. It polls `notification.unreadCount` every 30 s while the tab is visible.
- `/agenda/notificaciones` (`NotificationsContainer`): a banner to turn notices on, or `PushSettings` (turn off, iPhone / blocked / error explanations); the list (`notification.list`, infinite query with the API's cursor), "Marcar todas como leídas" only while something is unread, "Ver más". Tapping a notice marks it read and opens its `url`.

## How to test

Vitest + jsdom + Testing Library (`src/**/*.test.{ts,tsx}`). Clerk and `next/navigation` are mocked globally in `src/test/setup.ts`; override per test. To test role DENIAL, override the `Protect` mock (the default passthrough renders children for everyone).

When you mock `useTRPC`, give the query keys the real shape's prefix (`["notification", "list", ...]`, `["notification", "unreadCount"]`) and mock `pathFilter`/`queryKey` to return a prefix, never one flat key reused by every query. A mock where every key matches hides a wrong invalidation; assert what the user sees after the mutation (the refetched list), not only that the mutation was called.

## Do NOT

- Bring Fulbbo branding or copy, or import from `../fulbito` (copied Fulbbo code is fine when adapted and tested here, ADR 0005).
- Add a route that bypasses `middleware.ts` authentication without listing it as public on purpose.
- Read `process.env` outside `src/env.ts`.
- Put business logic or Drizzle queries in the app.
- Add `as any` in production code.

## Landing

- `/` is a dark hero (`hero.tsx`: section links, CTAs, two tilted phones; its floating cards hang off the phones' bottom edge and never cover the screens, and their copy stays to one short line), how-it-works steps, live demo, feature cards (`feature-cards.tsx`), the portable-agenda message, pricing, native FAQ disclosures, the maker/contact section and legal footer. New sections live in `_components/landing/`, one component per file.
- Phone mockups are real screenshots of the demo, never hand-drawn UI: `PhoneFrame` (`phone-frame.tsx`, an iPhone SVG frame adapted from the 21st.dev "iPhone 16 Pro" component) wraps `public/landing/{page,booking,agenda,notifications}.png`. Re-capture them after a visible change to those screens: with the app up and the demo seeded, `node scripts/capture-landing-shots.mjs [baseUrl]` from `apps/nextjs` (it books three fictional clients for tomorrow, then shoots; `--shots-only` skips the booking), look at the PNGs and commit them. Capture during the demo's opening hours so the page does not say "Cerrado". A feature in `FEATURES` with a `shot` gets a phone card; the others get a text card.
- The landing already sells one launch feature that is NOT built yet (owner's decision, 2026-11-13): the automatic WhatsApp reminder (Meta API). They appear in `FEATURES`, the pricing list, the FAQ answer about reminders, `metadata.description` and the hero's WhatsApp bubbles, whose message wording is illustrative. Do not deploy this landing to production before the reminder exists and the confirmation code passes parent checks, and match the copy to the real messages when they do.
- Pricing reuses the landing's `FEATURES`: one plan whose price is `SITE.monthlyPrice` (the pricing section and the FAQ both read it), without billing-flow promises. The launch offer `SITE.founder` (percentage off the list price for the first N barbers, kept while subscribed; a percentage so it follows price updates) shows in both too; it is not counted by the app, so remove it by hand once the spots are taken.
- A feature that changes what the product does updates, in the same PR, `FEATURES` (`page.tsx`, also the pricing list), `QUESTIONS` (`_components/landing/faq.tsx`) and the landing `metadata.description` when it mentions it. Example: automatic WhatsApp reminders make the FAQ answer "no se manda automáticamente por WhatsApp" false. Mockups are hidden from assistive technology.
- `SITE.whatsapp` in `src/lib/site.ts` is the single source for the contact number (digits only, international format for `wa.me`, with the 9 of Argentine mobiles). Both the inline contact and floating WhatsApp button appear only on the landing; the FAQ uses native `<details>/<summary>` without JavaScript.

## WhatsApp booking code

- `BookingFlow` requests a code after validated name/WhatsApp, then renders `PhoneCodeForm` (six-digit input, resend, change-phone action, Spanish errors). It creates no booking until `publicBooking.verifyCode` returns a proof. Name and phone stay mounted when moving between steps.
- `lib/phone-proofs.ts` keeps up to twenty `{ slug, phone, token, expiresAt }` entries under `turno:phone-proofs` in localStorage, ignoring corrupt or unavailable storage. A non-expired match skips the code step; the server still validates account + phone + token on every create. A server-rejected proof is forgotten and the code step starts again. An unavailable localStorage still permits this booking using the in-memory proof.
- `BookingFlow` retains a just-verified proof in memory immediately, as well as saving it. A retry after an ordinary create failure reuses that unexpired phone-bound proof rather than verifying the consumed code again, even when localStorage is unavailable. `PRECONDITION_FAILED` clears both copies and requests a new code. Its optional `now` dependency lets unit tests inject the clock without fixed-date/real-clock mixing.
- Remembering the bearer proof for ninety days is the S3 product decision: it is scoped to account + phone and hashed server-side, not a client-only authorization gate. Shared-device tradeoff: anyone using the same browser storage can book as that verified phone until expiry or storage removal; this is not a customer login. Do not expand its scope or lifetime silently.
- The server's `profile.isDemo` skips the code step; it is only a UI shortcut, never the server's authorization decision. The API resolves the demo identity independently.
- `WHATSAPP_BOOKING_CODE` (`true`/`false`, optional) turns the booking code on; the booking flow asks for it only when `profile.phoneCodeRequired`.
- `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN` are optional server-only env declarations. See README for the production requirement and development console fallback.
- Existing public-booking and notification e2e seed a real hashed proof through `e2e/helpers/db.ts::seedPublicPhoneProof` and preload its browser token. They neither send paid messages nor expose plaintext verification codes. Unit tests cover the code step separately. Parent owns migration generation and all execution for T1; no passing runtime result is claimed here.

## Live demo

- `/demo` is the seeded demo barber's ordinary `/{slug}` page; `publicBooking.profile` returns `isDemo`, and the page then shows `DemoStrip where="public"` (`app/_components/demo-strip.tsx`) with links to the panel (`/probar`) and to sign up.
- `/reserva/{token}` of a demo booking (`publicBooking.get` returns `isDemo`) keeps the same public banner above the confirmation and the booking view, so the visitor can still reach the panel after booking.
- `/probar` (`probar/_components/demo-entry.tsx`): "Entrar al panel" calls `demo.startSession`, signs in with `signIn.create({ strategy: "ticket", ticket })`, activates the session and opens `/agenda`. A tRPC error shows its own message; a Clerk failure shows a Spanish fallback. Signed in already: a link to the own agenda, the session is never replaced.
- In the panel, `account.me.isDemo` makes `AgendaTopBar` show `DemoStrip where="panel"` and a "Salir" button instead of the push controls (push is refused for the demo). "Crear mi agenda" signs out first, or sign-in would land back in the shared demo session.
- Demo visitors cannot create, edit, or activate/deactivate services; visitor-entered booking and waitlist phone numbers are masked in the shared panel, while seeded contacts remain readable. The API owns this policy (`packages/api/src/modules/demo/demo-phone.ts`); `agenda-day.ts` recognizes its mask marker to suppress WhatsApp links.
- The landing links both: "Ver la demo" (`/demo`) and "Probar el panel" (`/probar`).
