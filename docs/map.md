# System map

Start here to find a screen, its API, and its stored data. This map describes the code, not a deployment audit.
For contribution rules read [root guidance](../CLAUDE.md). For layers and time concepts read [architecture](architecture.md). Package details: [API](../packages/api/CLAUDE.md), [database](../packages/db/CLAUDE.md), [web](../apps/nextjs/CLAUDE.md), [UI](../packages/ui/CLAUDE.md).

The architecture document contains historical phase/status notes. The code now includes public booking, push, reminders, and the panel. Use the inventories below for the current implementation.

## Screens

### Screen navigation by role

Read the [ten-minute tour](start-here.md) first if the product is new to you. Arrows below mean an on-screen link or a successful action, not a guarantee of authorization. The barber's four bottom tabs are reachable from each main tab; detail screens return to their owning area.

```mermaid
flowchart TD
  subgraph Visitors["Client and visitor"]
    Home["Landing: /"] --> Signin["Sign in or sign up: /sign-in"]
    Home --> Demo["Shared panel entry: /probar"]
    Home --> PublicDemo["Fictional public page: /demo"]
    Shared["Shared barber link"] --> Public["Public page: /[slug]"]
    PublicDemo --> Demo
    Public -->|Successful booking or remembered visit| Reservation["Private visit: /reserva/[token]"]
    Reservation -->|Move visit within same screen| Reservation
    Public -->|Waitlist notice returns here| Public
    Home --> Terms["Terms: /terminos"]
    Home --> Privacy["Privacy: /privacidad"]
    Network["Failed network navigation"] --> Offline["Offline: /offline"]
    Offline -->|Reload current page| Offline
  end
```

```mermaid
flowchart TD
  Signin["Sign in: /sign-in"] --> Agenda["Agenda and first-time onboarding: /agenda"]
  Demo["Demo entry: /probar"] --> Agenda
  Tabs["Bottom navigation on main barber screens"] <--> Agenda
  Tabs <--> Clients["Clients and records: /agenda/clientes"]
  Tabs <--> Page["My public page: /agenda/pagina"]
  Tabs <--> Settings["Settings: /agenda/ajustes"]
  Page --> Profile["Edit profile: /agenda/perfil"]
  Page --> Gallery["Work photos: /agenda/fotos"]
  Page --> Share["Download share images: /agenda/compartir"]
  Page --> Public["Open public link: /[slug]"]
  Settings --> Services["Services: /agenda/servicios"]
  Settings --> Hours["Hours and cutoff: /agenda/horarios"]
  Settings --> Help["Help and installation: /agenda/ayuda"]
  Settings -->|Sign out| Home["Landing: /"]
  Bell["Notification bell in agenda header"] --> Notices["History and push settings: /agenda/notificaciones"]
  Notices -->|Open notice| Agenda
```

```mermaid
flowchart LR
  Login["Sign in: /sign-in"] --> Default["Default redirect: /agenda"]
  Address["Open /admin directly"] --> Gate{"Signed in and allow-listed?"}
  Gate -->|Yes| Admin["Accounts and access actions: /admin"]
  Gate -->|No| Deny["Denied: not found or authentication middleware"]
  Admin -->|Extend, suspend, reactivate or set date| Admin
```

Navigation sources: `apps/nextjs/src/app/agenda/_components/agenda-nav.tsx`, `apps/nextjs/src/app/agenda/_components/page-hub/page-sections.ts`, `apps/nextjs/src/app/agenda/_components/settings/settings-sections.ts`, `apps/nextjs/src/app/agenda/_components/notifications/notification-bell.tsx`, `apps/nextjs/src/app/admin/layout.tsx`, and the screen files below. The admin screen is a direct route, not a bottom-tab destination.

Routes come from every `page.tsx` under `apps/nextjs/src/app`. Component names below are searchable in that directory. Calls include mounted child components, not just the page shell.

All `/agenda` screens also mount the shared layout: `account.me`, `push.publicKey`, `push.subscribe` (device resync), and `notification.unreadCount`. Push settings can call `push.unsubscribe`. These belong to account, push, and notification. See `apps/nextjs/src/app/agenda/layout.tsx` and the notifications guide.

| Route                                                                               | Who uses it     | What it is for                                                  | Entry container component                                                                  | tRPC procedures it calls                                                                                                                                                                                                                                                     | API module(s)                                                                                     |
| ----------------------------------------------------------------------------------- | --------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| [`/`](../apps/nextjs/src/app/page.tsx)                                              | visitor         | Product explanation, pricing, demo and signup links             | HomePage; Hero, Pains, Pricing, Faq                                                        | None                                                                                                                                                                                                                                                                         | None                                                                                              |
| [`/[slug]`](../apps/nextjs/src/app/[slug]/page.tsx)                                 | visitor         | View a barber and book a service                                | BarberPage -> BookingFlow, MyBookings, WaitlistJoin                                        | publicBooking.profile, slots, create, requestCode, verifyCode, get; bookingReminder.publicKey; waitlist.join                                                                                                                                                                 | public-booking, phone-verification, availability, booking, booking-reminder, waitlist, rate-limit |
| [`/reserva/[token]`](../apps/nextjs/src/app/reserva/[token]/page.tsx)               | visitor         | Keep, cancel, reschedule and request a reminder for one booking | ReservationContainer -> Confirmation / ReservationView, ReschedulePanel, BookingReminder   | publicBooking.get, cancel, rescheduleSlots, reschedule; bookingReminder.publicKey, status, subscribe, unsubscribe                                                                                                                                                            | public-booking, booking, booking-reminder, rate-limit                                             |
| [`/probar`](../apps/nextjs/src/app/probar/page.tsx)                                 | visitor         | Enter the shared demo panel                                     | DemoEntry                                                                                  | demo.startSession                                                                                                                                                                                                                                                            | demo, rate-limit                                                                                  |
| [`/empezar`](../apps/nextjs/src/app/empezar/page.tsx)                               | visitor         | Build a draft (name, one service, hours) before signing up      | DraftContainer, DraftForm                                                                  | None (localStorage `tl_onboarding_draft_v1`; created after onboarding via service.create and schedule.setWeekly)                                                                                                                                                             | None                                                                                              |
| [`/agenda`](../apps/nextjs/src/app/agenda/page.tsx)                                 | barber          | Onboard or manage day/week agenda and summaries                 | AgendaContainer -> OnboardingForm / AgendaViews -> DayAgendaContainer, WeekAgendaContainer | account.me, checkSlug, onboard, signPhotoUpload, phoneCodeRequired, requestPhoneCode, verifyPhoneCode; booking.day, createAppointment, createBlock, cancel, markAttendance, reminderList, markReminderSent, attendanceStats, incomeSummary; schedule.getWeekly; service.list | account, signup-phone, phone-verification, booking, schedule, service                             |
| [`/agenda/ajustes`](../apps/nextjs/src/app/agenda/ajustes/page.tsx)                 | barber          | Open service, schedule, help and account settings               | SettingsContainer                                                                          | account.me                                                                                                                                                                                                                                                                   | account                                                                                           |
| [`/agenda/ayuda`](../apps/nextjs/src/app/agenda/ayuda/page.tsx)                     | barber          | Read link-sharing, notifications and install instructions       | HelpContainer -> HelpContent                                                               | account.me                                                                                                                                                                                                                                                                   | account                                                                                           |
| [`/agenda/clientes`](../apps/nextjs/src/app/agenda/clientes/page.tsx)               | barber          | Search clients, open their record, contact waitlist             | ClientsContainer -> ClientRecordContainer, WaitlistSummary                                 | account.me; booking.clients, attendanceStats, reminderList, markReminderSent; clients.record, saveNote; waitlist.pending, markNotified                                                                                                                                       | account, booking, clients, waitlist                                                               |
| [`/agenda/compartir`](../apps/nextjs/src/app/agenda/compartir/page.tsx)             | barber          | Preview and download public-link share images                   | ShareContainer -> ShareKit                                                                 | account.me                                                                                                                                                                                                                                                                   | account                                                                                           |
| [`/agenda/fotos`](../apps/nextjs/src/app/agenda/fotos/page.tsx)                     | barber          | Upload and remove public gallery photos                         | GalleryContainer                                                                           | account.me; gallery.list, signUpload, add, remove                                                                                                                                                                                                                            | account, gallery, photo-deletion                                                                  |
| [`/agenda/horarios`](../apps/nextjs/src/app/agenda/horarios/page.tsx)               | barber          | Edit week, exceptions and client cancellation cutoff            | ScheduleContainer, CancellationWindowContainer                                             | account.me, updateSettings; schedule.getWeekly, setWeekly, listExceptions, createException, deleteException                                                                                                                                                                  | account, schedule                                                                                 |
| [`/agenda/notificaciones`](../apps/nextjs/src/app/agenda/notificaciones/page.tsx)   | barber          | Read notice history and configure push                          | NotificationsContainer                                                                     | notification.list, unreadCount, markRead, markAllRead; push.publicKey, subscribe, unsubscribe                                                                                                                                                                                | notification, push                                                                                |
| [`/agenda/pagina`](../apps/nextjs/src/app/agenda/pagina/page.tsx)                   | barber          | Public-page settings hub and share link                         | PageContainer                                                                              | account.me                                                                                                                                                                                                                                                                   | account                                                                                           |
| [`/agenda/perfil`](../apps/nextjs/src/app/agenda/perfil/page.tsx)                   | barber          | Edit name, contact, location, bio and avatar                    | ProfileContainer                                                                           | account.me, editProfile, signPhotoUpload, updatePhoto, phoneCodeRequired, requestPhoneCode, verifyPhoneCode                                                                                                                                                                  | account, signup-phone, phone-verification, photo-deletion                                         |
| [`/agenda/servicios`](../apps/nextjs/src/app/agenda/servicios/page.tsx)             | barber          | Create, edit and deactivate services                            | ServicesContainer                                                                          | account.me; service.list, create, update, setActive                                                                                                                                                                                                                          | account, service                                                                                  |
| [`/admin`](../apps/nextjs/src/app/admin/page.tsx)                                   | admin           | Inspect accounts and change paid/trial access                   | AdminContainer -> AccountsTable (AdminAccount is its row type)                             | admin.accounts, extend, suspend, reactivate, setUntil                                                                                                                                                                                                                        | admin                                                                                             |
| [`/offline`](../apps/nextjs/src/app/offline/page.tsx)                               | visitor, barber | Retry failed offline navigation                                 | OfflinePage                                                                                | None                                                                                                                                                                                                                                                                         | None                                                                                              |
| [`/privacidad`](../apps/nextjs/src/app/privacidad/page.tsx)                         | visitor         | Read privacy terms and contact details                          | PrivacyPage -> LegalPage                                                                   | None                                                                                                                                                                                                                                                                         | None                                                                                              |
| [`/terminos`](../apps/nextjs/src/app/terminos/page.tsx)                             | visitor         | Read service terms                                              | TermsPage -> LegalPage                                                                     | None                                                                                                                                                                                                                                                                         | None                                                                                              |
| [`/sign-in/[[...sign-in]]`](../apps/nextjs/src/app/sign-in/[[...sign-in]]/page.tsx) | barber, admin   | Clerk sign-in and signup; redirects to agenda                   | SignInPage -> Clerk SignIn                                                                 | None (Clerk handles identity)                                                                                                                                                                                                                                                | None                                                                                              |

`/demo` is a slug handled by `/[slug]`, not another `page.tsx`. Share-image endpoints under `/agenda/compartir` are route handlers, not screens.

## API modules

### How modules collaborate

A solid arrow points from a consumer to the provider it calls through an injected contract (a port). Dashed arrows are direct pure calculations or repository composition, not service-to-service ports. Authentication and rate limiting wrap the routes; they are not extra booking states.

```mermaid
flowchart LR
  Public["public-booking"] -->|PhoneVerificationPort| Verify["phone-verification"]
  Public -->|BarberNotifier| Push["push"]
  Public -->|NoticeRecorder| Notices["notification"]
  Public -->|WaitlistHooks| Wait["waitlist"]
  Public -.->|Pure functions| Availability["availability"]
  Public -.->|Repository composition| Booking["booking"]
  Public -.->|Repository composition| Gallery["gallery"]
  Booking -->|WaitlistHooks| Wait
  Booking -.->|Working-range subtraction| Availability
  Schedule["schedule: independent service and repository"]
  Clients["clients"] -->|ClientRecordsPort| Booking
  Account["account"] -->|PhoneVerificationPort| Verify
  Verify -->|Repository port used for signup| Signup["signup-phone"]
  Account -->|PhotoDeletionsPort| Deletion["photo-deletion"]
  Gallery -->|PhotoDeletionsPort| Deletion
  Wait -->|isPhoneProven callback| Verify
  Push -->|PushSenderPort| WebPush["Web Push adapter"]
  Wait -->|PushSenderPort| WebPush
  Reminders["booking-reminder"] -->|PushSenderPort| WebPush
  Reminders -->|WhatsAppReminderPort| Meta["Meta adapter"]
  Verify -->|WhatsAppCodeSender| Meta
  Deletion -->|PhotoUploadsPort destroy| Cloud["Cloudinary adapter"]
  Account -->|PhotoUploadsPort| Cloud
  Gallery -->|PhotoUploadsPort| Cloud
  Admin["admin"] -->|ClerkUsersPort| Clerk["Clerk adapter"]
  Demo["demo"] -->|Injected token factory| Clerk
  Rate["rate-limit middleware"] -.->|Wraps public and signup mutations| Public
  Health["health: no module dependencies"]
```

Wiring evidence: the router files in `packages/api/src/modules/` build the real providers; `public-booking.repository.ts` composes the two repositories; `public-booking.service.ts` imports availability calculations. Signup storage is selected only for the account consumer; public verification uses the verification module's own repository. The demo has its own reset repository, not a call into the account service. All 19 module directories are represented here.

Router registration: `packages/api/src/root.ts`. Each row cites a directory containing its router/service/repository. Procedure access builders are defined in `packages/api/src/trpc.ts`.

**Access legend:** public = no Clerk login; limited = public plus per-IP counter; protected = Clerk login; professional = protected plus server-resolved individual account/barber and access gate; non-demo = additionally refuses demo; any-access = allows expired access; admin = protected plus ADMIN_USER_IDS. No current module router uses orgProcedure. Internal modules do not have an HTTP router merely because they have a folder.

| Module                                                                | What it does                                               | Router procedures (access)                                                                                                                                                                                                 | DB tables it touches                                                                                                                        | Other modules it depends on (ports)                                                                                                                        |
| --------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [account](../packages/api/src/modules/account/)                       | Onboard, resolve account and edit public profile/settings  | protected: me, onboard, checkSlug, phoneCodeRequired; user-limited: requestPhoneCode, verifyPhoneCode; non-demo protected: signPhotoUpload; non-demo professional: updateProfile, updateSettings, editProfile, updatePhoto | account, professional, trial_phone, photo_deletion; signup code/proof via port                                                              | phone-verification with signup-phone store; photo-deletion via deletions                                                                                   |
| [admin](../packages/api/src/modules/admin/)                           | Back office access management                              | admin: accounts, extend, suspend, reactivate, setUntil                                                                                                                                                                     | account, professional, booking                                                                                                              | None; ClerkUsersPort is external                                                                                                                           |
| [availability](../packages/api/src/modules/availability/)             | Pure slot and open-status calculations                     | None                                                                                                                                                                                                                       | None (plain input rows)                                                                                                                     | None                                                                                                                                                       |
| [booking](../packages/api/src/modules/booking/)                       | Barber appointments, blocks, attendance, client aggregates | professional: day, createBlock, createAppointment, markAttendance, reminderList, clients, markReminderSent, attendanceStats, incomeSummary; any-access: cancel                                                             | account, service, weekly_schedule, schedule_exception, booking, booking_reminder                                                            | waitlist via WaitlistHooks                                                                                                                                 |
| [booking-reminder](../packages/api/src/modules/booking-reminder/)     | Token-owned client reminders and hourly delivery           | public: publicKey, status; limited: subscribe, unsubscribe                                                                                                                                                                 | booking_reminder, booking, account, professional, service                                                                                   | None; WebPushSender and WhatsAppReminderPort are external                                                                                                  |
| [clients](../packages/api/src/modules/clients/)                       | Private client note and booking history view               | professional: record, saveNote                                                                                                                                                                                             | client_note, account, professional; booking/service through port                                                                            | booking via ClientRecordsPort                                                                                                                              |
| [demo](../packages/api/src/modules/demo/)                             | Shared demo account reset and Clerk ticket                 | limited: startSession                                                                                                                                                                                                      | account and demo child rows (see demo.repository.ts); booking_reminder cascades with booking                                                | None; Clerk token factory is external                                                                                                                      |
| [gallery](../packages/api/src/modules/gallery/)                       | Public work-photo collection                               | professional: list; non-demo professional: signUpload, add, remove                                                                                                                                                         | professional_photo, photo_deletion                                                                                                          | photo-deletion via deletions                                                                                                                               |
| [health](../packages/api/src/modules/health/)                         | Return service health and current timestamp                | public: check                                                                                                                                                                                                              | None                                                                                                                                        | None                                                                                                                                                       |
| [notification](../packages/api/src/modules/notification/)             | Durable barber notice history                              | professional: list, unreadCount; any-access: markRead, markAllRead; internal: recordNotice                                                                                                                                 | notification                                                                                                                                | None                                                                                                                                                       |
| [phone-verification](../packages/api/src/modules/phone-verification/) | Issue codes and reusable phone proofs                      | None; public-booking/account expose it                                                                                                                                                                                     | phone_verification_code, phone_verification_proof (or signup store)                                                                         | None; WhatsAppCodeSender is external                                                                                                                       |
| [photo-deletion](../packages/api/src/modules/photo-deletion/)         | Retry deletion of detached images                          | No tRPC endpoint; internal flush, retryPending                                                                                                                                                                             | [photo_deletion](../packages/db/src/schema/photo-deletion.ts)                                                                               | None; photo storage port is external                                                                                                                       |
| [public-booking](../packages/api/src/modules/public-booking/)         | Public profile, slots and token-owned booking lifecycle    | public: activeSlugs, profile, slots, get, rescheduleSlots; limited: requestCode, verifyCode, create, cancel, reschedule                                                                                                    | professional, account, service, weekly_schedule, schedule_exception, booking, booking_reminder, professional_photo; code/proof through port | booking and gallery repositories composed; availability engine; PhoneVerificationPort, BarberNotifier (push), NoticeRecorder (notification), WaitlistHooks |
| [push](../packages/api/src/modules/push/)                             | Register barber devices and deliver push                   | professional: publicKey; non-demo professional: subscribe; any-access: unsubscribe                                                                                                                                         | [push_subscription](../packages/db/src/schema/push.ts)                                                                                      | None; WebPushSender is external                                                                                                                            |
| [rate-limit](../packages/api/src/modules/rate-limit/)                 | Persist fixed-window abuse counters                        | Middleware, not a router                                                                                                                                                                                                   | [rate_limit](../packages/db/src/schema/rate-limit.ts)                                                                                       | None                                                                                                                                                       |
| [schedule](../packages/api/src/modules/schedule/)                     | Replace weekly hours and manage exceptions                 | professional: getWeekly, setWeekly, listExceptions, createException, deleteException                                                                                                                                       | weekly_schedule, schedule_exception, booking                                                                                                | Shared scheduling lock with booking (repository protocol, not service call)                                                                                |
| [service](../packages/api/src/modules/service/)                       | Barber service catalog                                     | professional: list; non-demo professional: create, update, setActive                                                                                                                                                       | service                                                                                                                                     | None                                                                                                                                                       |
| [signup-phone](../packages/api/src/modules/signup-phone/)             | Adapt verification storage to pre-account Clerk users      | None; exposed through account                                                                                                                                                                                              | signup_phone_code, signup_phone_proof                                                                                                       | Implements phone-verification repository port                                                                                                              |
| [waitlist](../packages/api/src/modules/waitlist/)                     | Match waiting clients to freed slots                       | limited: join; professional: pending, markNotified; internal hooks: onSlotFreed, onBooked                                                                                                                                  | waitlist_entry, waitlist_notice, professional, account, booking                                                                             | phone-verification through isPhoneProven; WebPushSender external                                                                                           |

Repository and service sources: `packages/api/src/modules/`. See the [public booking](../packages/api/src/modules/public-booking/README.md), booking, [phone verification](../packages/api/src/modules/phone-verification/README.md) and availability READMEs.

## Database tables

### Complete table relationships

This diagram includes every table declared in the schema directory. Entity names are SQL table names; attributes use the TypeScript column names from the schema. Only key and behavior-defining columns are shown, not every timestamp or payload. Lines are actual foreign keys, not inferred relationships by matching a phone or image name. A booking may have no service because blocks do not need one. The four unconnected tables are intentionally pre-account or global.

```mermaid
erDiagram
  account {
    uuid id PK
    accountKind kind
    text clerkOrgId UK
    text ownerClerkUserId
    text timezone
    smallint slotStepMin
    smallint holdMinutes
    smallint cancellationWindowHours
    accessStatus accessStatus
    timestamp accessUntil
  }
  booking {
    uuid id PK
    uuid accountId FK
    uuid professionalId FK
    uuid serviceId FK
    bookingKind kind
    timestamp startsAt
    timestamp endsAt
    bookingStatus status
    integer price
    timestamp holdExpiresAt
    text clientName
    text clientPhone
    text accessToken UK
    integer depositAmount
    timestamp reminderSentAt
    reminderChannel reminderChannel
    text createdBy
  }
  professional {
    uuid id PK
    uuid accountId FK
    text clerkUserId
    text slug UK
    text whatsapp
    integer depositAmount
    depositMode depositMode
    smallint minLeadMinutes
    boolean isActive
  }
  service {
    uuid id PK
    uuid accountId FK
    uuid professionalId FK
    smallint durationMin
    integer price
    boolean isActive
  }
  client_note {
    uuid id PK
    uuid accountId FK
    uuid professionalId FK
    text clientKey
  }
  professional_photo {
    uuid id PK
    uuid accountId FK
    uuid professionalId FK
    text publicId UK
  }
  notification {
    uuid id PK
    uuid accountId FK
    uuid professionalId FK
    notificationKind kind
    text url
    timestamp readAt
  }
  phone_verification_code {
    uuid id PK
    uuid accountId FK
    text phone
    text codeHash
    integer attempts
    timestamp expiresAt
    timestamp usedAt
  }
  phone_verification_proof {
    uuid id PK
    uuid accountId FK
    text phone
    text tokenHash
    timestamp expiresAt
  }
  photo_deletion {
    text publicId PK
    uuid accountId FK
  }
  push_subscription {
    uuid id PK
    uuid accountId FK
    uuid professionalId FK
    text endpoint UK
    boolean isActive
  }
  rate_limit {
    text key PK
    timestamp windowStart PK
    integer count
  }
  booking_reminder {
    uuid id PK
    uuid accountId FK
    uuid bookingId FK
    text endpoint
    timestamp sentAt
  }
  weekly_schedule {
    uuid id PK
    uuid accountId FK
    uuid professionalId FK
    smallint dayOfWeek
    smallint startMinute
    smallint endMinute
  }
  schedule_exception {
    uuid id PK
    uuid accountId FK
    uuid professionalId FK
    timestamp startsAt
    timestamp endsAt
    scheduleExceptionKind kind
  }
  signup_phone_code {
    uuid id PK
    text clerkUserId
    text phone
    text codeHash
    integer attempts
    timestamp expiresAt
    timestamp usedAt
  }
  signup_phone_proof {
    uuid id PK
    text clerkUserId
    text phone
    text tokenHash
    timestamp expiresAt
  }
  trial_phone {
    text phone PK
  }
  waitlist_entry {
    uuid id PK
    uuid accountId FK
    uuid professionalId FK
    text clientName
    text clientPhone
    date preferredDate
    waitlistBand preferredBand
    waitlistStatus status
    text endpoint
    timestamp expiresAt
    timestamp notifiedAt
  }
  waitlist_notice {
    uuid id PK
    uuid accountId FK
    uuid entryId FK
    timestamp startsAt
    reminderChannel channel
  }
  account ||--o{ booking : owns
  professional ||--o{ booking : scopes
  account ||--o{ professional : owns
  account ||--o{ service : owns
  professional ||--o{ service : scopes
  account ||--o{ client_note : owns
  professional ||--o{ client_note : scopes
  account ||--o{ professional_photo : owns
  professional ||--o{ professional_photo : scopes
  account ||--o{ notification : owns
  professional ||--o{ notification : scopes
  account ||--o{ phone_verification_code : owns
  account ||--o{ phone_verification_proof : owns
  account ||--o{ photo_deletion : owns
  account ||--o{ push_subscription : owns
  professional ||--o{ push_subscription : scopes
  account ||--o{ booking_reminder : owns
  account ||--o{ weekly_schedule : owns
  professional ||--o{ weekly_schedule : scopes
  account ||--o{ schedule_exception : owns
  professional ||--o{ schedule_exception : scopes
  account ||--o{ waitlist_entry : owns
  professional ||--o{ waitlist_entry : scopes
  account ||--o{ waitlist_notice : owns
  service |o--o{ booking : selected_service
  booking ||--o| booking_reminder : client_device
  waitlist_entry ||--o{ waitlist_notice : offered_time
```

Foreign-key sources: `packages/db/src/schema/account.ts`, `packages/db/src/schema/booking.ts`, `packages/db/src/schema/catalog.ts`, `packages/db/src/schema/client-note.ts`, `packages/db/src/schema/gallery.ts`, `packages/db/src/schema/notification.ts`, `packages/db/src/schema/phone-verification.ts`, `packages/db/src/schema/photo-deletion.ts`, `packages/db/src/schema/push.ts`, `packages/db/src/schema/rate-limit.ts`, `packages/db/src/schema/reminder.ts`, `packages/db/src/schema/schedule.ts`, `packages/db/src/schema/signup-phone.ts`, `packages/db/src/schema/waitlist.ts`. Composite professional keys carry account ownership; the booking service key also carries the professional. Neither client notes nor phone proofs have a customer-table foreign key: no such table exists.

Names below are SQL table names, not TypeScript exports. Definitions: `packages/db/src/schema/index.ts` and the domain files beside it. Ownership means responsibility for behavior, not exclusive access.

| Table                                                                       | Purpose                                                                       | Owning module                              |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------ |
| [account](../packages/db/src/schema/account.ts)                             | Tenant, local time/settings, access status and expiry                         | account; admin changes access              |
| [professional](../packages/db/src/schema/catalog.ts)                        | Public barber identity, slug, contact and lead time                           | account                                    |
| [service](../packages/db/src/schema/catalog.ts)                             | Per-barber service name, duration, price and active flag                      | service                                    |
| [weekly_schedule](../packages/db/src/schema/schedule.ts)                    | Local weekday shifts in minutes since midnight                                | schedule                                   |
| [schedule_exception](../packages/db/src/schema/schedule.ts)                 | Absolute break, day-off or vacation interval                                  | schedule                                   |
| [booking](../packages/db/src/schema/booking.ts)                             | Appointments/blocks, lifecycle, price/location snapshots, public bearer token | booking; public-booking for client actions |
| [booking_reminder](../packages/db/src/schema/reminder.ts)                   | One client push device per booking; legacy sent_at is not the claim authority | booking-reminder                           |
| [client_note](../packages/db/src/schema/client-note.ts)                     | Private note keyed by barber and canonical client key                         | clients                                    |
| [professional_photo](../packages/db/src/schema/gallery.ts)                  | Public gallery image references                                               | gallery                                    |
| [photo_deletion](../packages/db/src/schema/photo-deletion.ts)               | Durable queue of detached Cloudinary public ids                               | photo-deletion; account/gallery enqueue    |
| [notification](../packages/db/src/schema/notification.ts)                   | Barber event history and read timestamp                                       | notification                               |
| [push_subscription](../packages/db/src/schema/push.ts)                      | Barber device endpoint, keys and active flag                                  | push                                       |
| [phone_verification_code](../packages/db/src/schema/phone-verification.ts)  | Account/phone code hash, attempts, expiry and consumption                     | phone-verification                         |
| [phone_verification_proof](../packages/db/src/schema/phone-verification.ts) | Account/phone bearer-proof hash and expiry                                    | phone-verification                         |
| [signup_phone_code](../packages/db/src/schema/signup-phone.ts)              | Pre-account code rows scoped to Clerk user and phone                          | signup-phone                               |
| [signup_phone_proof](../packages/db/src/schema/signup-phone.ts)             | Pre-account proof hashes scoped to Clerk user and phone                       | signup-phone                               |
| [trial_phone](../packages/db/src/schema/signup-phone.ts)                    | Global normalized-phone trial claim, survives account removal                 | account                                    |
| [rate_limit](../packages/db/src/schema/rate-limit.ts)                       | Per-rule/IP or signed-in-user hourly counters                                 | rate-limit                                 |
| [waitlist_entry](../packages/db/src/schema/waitlist.ts)                     | Desired date/band, phone, optional device and active/closed state             | waitlist                                   |
| [waitlist_notice](../packages/db/src/schema/waitlist.ts)                    | Deduplicate a freed-time notice per waitlist entry                            | waitlist                                   |

Do not apply the blanket tenant rule to pre-account/global abuse tables: signup_phone_code/proof use Clerk user ownership; trial_phone and rate_limit deliberately have no accountId. See [database guidance](../packages/db/CLAUDE.md).

## Background jobs and external services

### Daily job order

Schedules below are configured UTC times, with Buenos Aires equivalents for the current UTC-03:00 zone. The first job resets only the shared demo. The second runs its maintenance steps in order: photo cleanup deliberately goes last so slow image storage does not delay reminders.

```mermaid
flowchart TD
  V["Vercel daily scheduler"] --> Reset["07:00 UTC: reset-demo; 04:00 Buenos Aires"]
  V --> Reminder["Every hour: booking-reminders"]
  Reset --> Auth1{"Cron bearer secret valid?"}
  Auth1 -->|No| Reject1["401; no work"]
  Auth1 -->|Yes| Demo["Replace demo account and owned seed rows in one transaction"]
  Reminder --> Auth2{"Cron bearer secret valid?"}
  Auth2 -->|No| Reject2["401; no work"]
  Auth2 -->|Yes| Purge["1. Purge old rate_limit counters; wait at most 5 seconds"]
  Purge --> Send["2. Claim due booking reminders; Web Push then optional WhatsApp"]
  Send --> Expire["3. Mark due waitlist_entry rows expired"]
  Expire --> Photos["4. Retry up to 20 photo_deletion files; stop on first failure"]
  Photos --> Summary["Return counts; errors and production cron health go to Sentry"]
```

Schedule: `apps/nextjs/vercel.json:4`. Authorization and sequencing: `apps/nextjs/src/app/api/cron/booking-reminders/route.ts:40`, `apps/nextjs/src/app/api/cron/reset-demo/route.ts:1`. Reminder claims touch booking and booking_reminder; selection joins account, professional and service. Photo retry touches Cloudinary and the deletion queue. Rate purge failure/timeout, waitlist failure and photo failure are reported without undoing successful reminders; if the reminder step itself rejects, later steps are not reached. The five-second purge race bounds waiting, not cancellation of the underlying query. This is not a periodic hold-expiry job: overlapping expired holds are cleaned during booking insertion.

| Job/service                       | What it is used for                                                                        | Wiring                                                                                                                                                                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| booking-reminders cron            | Purge old rate counters, send due client reminders, expire waitlist, retry photo deletions | `apps/nextjs/src/app/api/cron/booking-reminders/route.ts`; `apps/nextjs/vercel.json`: every hour (`0 * * * *`); purge wait budget 5000 ms; route maxDuration 300 s                                                                                            |
| reset-demo cron                   | Replace the shared demo account with fresh relative-date seed                              | `apps/nextjs/src/app/api/cron/reset-demo/route.ts`; `apps/nextjs/vercel.json`: 07:00 UTC daily (04:00 Buenos Aires)                                                                                                                                           |
| Cron auth                         | Refuse calls without the configured bearer secret                                          | `apps/nextjs/src/lib/cron-auth.ts`; both routes read CRON_SECRET; missing secret always refuses                                                                                                                                                               |
| WhatsApp / Meta                   | Paid booking/signup authentication codes and optional next-day template reminders          | `packages/api/src/lib/whatsapp-code-sender.ts`, `packages/api/src/lib/whatsapp-reminder-sender.ts`; WHATSAPP_BOOKING_CODE, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_ACCESS_TOKEN; account/public-booking/booking-reminder routers wire adapters                     |
| Web push                          | Barber booking events, client reminders, freed-slot waitlist notices                       | `packages/api/src/lib/vapid-config.ts`, `packages/api/src/lib/web-push-sender.ts`; push, booking-reminder and waitlist routers; `apps/nextjs/public/sw.js` displays and opens notices                                                                         |
| Cloudinary                        | Signed browser uploads, transformed image delivery, queued deletion                        | `packages/api/src/lib/cloudinary-photos.ts`, `packages/api/src/lib/photo-upload.ts`; account/gallery/photo-deletion routers; `apps/nextjs/src/lib/cloudinary.ts` builds delivery URLs                                                                         |
| Clerk                             | Barber/admin identity, demo sign-in tickets and admin user details                         | `apps/nextjs/src/app/layout.tsx`, `apps/nextjs/src/middleware.ts`, `packages/api/src/trpc.ts`; demo/admin routers                                                                                                                                             |
| Google Maps                       | Optional public location map and geocoding                                                 | `apps/nextjs/src/lib/maps/google-maps.ts`; PublicMap on the slug page; [setup](google-maps-setup.md)                                                                                                                                                          |
| Sentry                            | Browser/server errors, filtered tRPC failures and production reminder-cron monitor         | `apps/nextjs/src/instrumentation.ts`, `apps/nextjs/src/instrumentation-client.ts`, `apps/nextjs/src/lib/sentry.ts`, `apps/nextjs/src/lib/sentry-scrub.ts`, `apps/nextjs/src/lib/trpc-error-log.ts`, `apps/nextjs/src/app/api/cron/booking-reminders/route.ts` |
| Vercel analytics / Speed Insights | Page and performance telemetry with URL redaction                                          | `apps/nextjs/src/app/_components/vercel-insights.tsx`, `apps/nextjs/src/lib/analytics-url.ts`; root layout                                                                                                                                                    |

Unverified: production credentials, template approval, actual cron delivery and external-provider dashboards are not observable from this source checkout.

## Feature guides

- [Public booking page and flow](features/public-booking.md)
- [WhatsApp phone verification](features/phone-verification.md)
- [Manage a booking](features/manage-booking.md)
- [Barber agenda and attendance](features/agenda.md)
- [Schedule and availability](features/schedule-availability.md)
- [Services](features/services.md)
- [Clients and client record](features/clients.md)
- [Waitlist](features/waitlist.md)
- [Reminders and notifications](features/reminders-notifications.md)
- [Public profile, gallery and sharing](features/profile-gallery.md)
- [Onboarding and signup phone](features/onboarding.md)
- [Pre-signup draft (`/empezar`)](features/pre-signup-draft.md)
- [Access, trial and billing state](features/access.md)
- [Live demo](features/demo.md)
- [Admin](features/admin.md)
- [Landing, help, installation and static pages](features/app-shell.md)
