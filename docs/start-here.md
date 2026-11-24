# Start here: a ten-minute tour

## 1. What this product does

This is a multi-trade appointment book for businesses in Argentina (nail studios, hair salons, beauty centers, massage, barbershops). The target customer works strictly by appointment: businesses with staff and independent professionals such as manicurists (ADR 0007); today the screens and account resolver serve individual professionals only, and shops are being built (`odd/tasks/shops-rbac.md`). A professional publishes a page with services, prices, work photos and available times. Clients book without creating an account; the professional manages visits, attendance and private client notes. The product administrator manages business access after payments arranged outside the app. Older docs say "barber" for any professional.

```mermaid
flowchart LR
  Client["Client or visitor"] -->|Choose a time without signing up| Public["Public booking page"]
  Barber["Barber"] -->|Sign in and manage the business| Panel["Private agenda"]
  Admin["Product administrator"] -->|Manage access across businesses| Office["Admin back office"]
  Public -->|Appointment appears| Panel
  Office -->|Allow or stop new work| Public
  Office -->|Working or read-only access| Panel
```

A product administrator is not a shop owner role. Only explicitly allowed signed-in users can enter the back office. The demo is a shared fictional business, not a fourth role or a private trial.

## 2. What talks to what

The browser shows the product; the server decides what is allowed. The API is part of the same application deployment, not a separately deployed backend. The database is the final protection against two clients taking overlapping times.

```mermaid
flowchart TB
  People["Clients, barbers and administrators"] -->|Pages and actions| App["Next.js app"]
  App -->|Validated requests| API["API"]
  API -->|Read and write business records| DB["Postgres on Supabase"]
  App <-->|Sign-in and sessions| Clerk["Clerk"]
  API -->|Check signed-in identity and fetch admin details| Clerk
  API -->|Verification codes and optional reminders| Meta["Meta WhatsApp"]
  Meta -->|Messages| People
  API -->|Device notifications| Push["Web Push"]
  Push -->|Browser notifications| People
  API -->|Sign uploads and delete detached files| Cloud["Cloudinary"]
  App <-->|Direct photo upload and image delivery| Cloud
  App -->|Filtered errors| Sentry["Sentry"]
  API -->|Filtered errors| Sentry
  Vercel["Vercel"] -->|Host application and trigger daily jobs| App
  App -->|Redacted page and performance analytics| Vercel
```

Photo files live outside the database; the database keeps their references. WhatsApp proves a phone number, while Clerk signs barbers in: they solve different problems. Push notifications are optional and require browser permission. Error monitoring and analytics are not business records.

Unverified: this checkout cannot establish production credentials, message-template approval, notification delivery, monitoring health or actual hosting schedules.

## 3. A client books a visit

The client opens the barber's link, chooses a service, day and time, and enters a name and WhatsApp number. When phone verification is enabled, the first booking from a browser requires a six-digit WhatsApp code; a remembered valid proof avoids asking again for up to 90 days for that business and number. The demo skips that requirement. A displayed time is only a proposal until the server accepts the booking.

```mermaid
flowchart TD
  Open["Open the barber link"] --> Service["Choose a service and day"]
  Service --> Available{"Any free times?"}
  Available -->|No| Change["Choose another day or join the waitlist"]
  Change --> Service
  Available -->|Yes| Time["Choose time and enter contact details"]
  Time --> Proof{"Phone proof required and not remembered?"}
  Proof -->|Yes| Code["Receive a WhatsApp code and enter it"]
  Code --> Valid{"Correct and still valid?"}
  Valid -->|No| Retry["Correct the code or request another within limits"]
  Retry --> Code
  Valid -->|Yes| Save["Confirm booking"]
  Proof -->|No| Save
  Save --> Result{"Time still free and access allowed?"}
  Result -->|No| Refresh["Read the error and choose an available time"]
  Refresh --> Service
  Result -->|Yes| Done["Keep the private reservation link"]
  Done --> Notice["Booking appears in the barber agenda with a notice"]
```

The normal public flow confirms immediately: it does not collect deposits. The confirmation offers a device reminder when supported. A failed notification does not undo a saved booking. Keep the private reservation link private: anyone who has it can manage that visit.

## 4. A barber's first day

Signing up does not automatically publish bookable hours or create services. After setup, the barber must add both before sharing the link with clients. A reused verified trial phone can create an account without working trial access, so setup success does not always mean bookings are enabled.

```mermaid
flowchart TD
  Signup["Sign up or sign in"] --> Profile["Add photo, name and permanent public link"]
  Profile --> Contact["Add WhatsApp and location, then an optional introduction"]
  Contact --> Verify["Verify WhatsApp if required"]
  Verify --> Submit{"Profile accepted?"}
  Submit -->|No| Fix["Fix fields, photo ownership or link conflict"]
  Fix --> Profile
  Submit -->|Yes| Access{"Working access available?"}
  Access -->|No| Owner["Contact the product owner about access"]
  Access -->|Yes| Setup["Add services and weekly hours"]
  Setup --> Share["Preview and share the public link or QR image"]
  Share --> Client["A client books a free time"]
  Client --> Agenda["Open the visit in the agenda"]
  Agenda --> Attendance["After it starts, mark attended or no-show"]
```

## 5. A client cancels or moves a visit

A client uses the same private link, not a new login or phone code. The barber's cancellation window determines when changes stop. Moving a visit preserves the link and booked price, but uses the service's current duration and the current location; the old visit is cancelled and a replacement is saved atomically.

```mermaid
flowchart TD
  Link["Open the private reservation link"] --> Exists{"Reservation found?"}
  Exists -->|No| Missing["Link unavailable; contact the barber"]
  Exists -->|Yes| Window{"Upcoming and within change window?"}
  Window -->|No| Read["Read the visit details; changes unavailable"]
  Window -->|Yes| Action{"Cancel or move?"}
  Action -->|Cancel| Confirm["Confirm cancellation"]
  Confirm --> Cancelled["See cancelled visit"]
  Action -->|Move| Choose["Choose another available day and time"]
  Choose --> Saved{"New time accepted?"}
  Saved -->|No| Choose
  Saved -->|Yes| Moved["See replacement through the same link"]
  Cancelled --> Freed["Eligible waiting clients may hear about the freed time"]
  Moved --> Freed
```

Expired business access still allows reading and cancelling an existing reservation, but not moving it. A move only offers the old time to the waitlist when the new visit does not overlap it.

## 6. How one request travels

The screen collects a person's choice and shows the result. The tRPC router checks the request format and identity or public access rules. The service applies business rules without talking directly to the database. The repository translates reads and writes into database operations. The database stores the result and enforces constraints, including overlapping active bookings.

```mermaid
sequenceDiagram
  participant Screen
  participant Router as tRPC router
  participant Service
  participant Repository
  participant DB as Database
  Screen->>Router: Request an action
  Router->>Service: Validated input and resolved ownership
  Service->>Repository: Read facts needed for the decision
  Repository->>DB: Scoped query
  DB-->>Service: Facts through repository
  alt Rules permit the action
    Service->>Repository: Save guarded change
    Repository->>DB: Transaction and constraints
    DB-->>Screen: Saved result through the layers
  else Invalid action or concurrent conflict
    Service-->>Screen: Explain refusal through the router
  end
```

Static legal pages need none of these business layers. Time-slot calculation is a pure calculation used by the booking service, not a second database or an independent network service.

## 7. Glossary

| Term                              | Meaning                                                                                                                                                                                                                                  |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account                           | A business boundary for data and access. An individual account belongs to one self-employed barber. A shop account represents an organization in the data model; its multi-staff product flow is not implemented.                        |
| Professional                      | The barber identity that owns services, hours and a public page. Distinct from the business account even when there is only one barber.                                                                                                  |
| Slug                              | The unique, permanent, readable ending of the barber's public web address.                                                                                                                                                               |
| Service                           | Something the barber offers, with a name, duration and price. Deactivation stops new selection without deleting history.                                                                                                                 |
| Weekly hours                      | Recurring working shifts in the business's local time zone. A day may have several shifts.                                                                                                                                               |
| Exception                         | A specific break, day off or vacation that removes time from weekly hours.                                                                                                                                                               |
| Slot                              | A proposed start and end that fits a service, working hours, lead time and existing reservations. Not a reservation until saved.                                                                                                         |
| Hold                              | A pending-deposit booking that can temporarily block time until its expiry. The current public flow does not create these or collect deposits.                                                                                           |
| Booking                           | An appointment or a barber-created block of unavailable time.                                                                                                                                                                            |
| Booking statuses                  | Pending deposit is a hold; confirmed occupies time; cancelled no longer does; completed means attended; no-show means the client did not attend. Rescheduled is not a stored status: it cancels the old visit and creates a replacement. |
| Attendance                        | The barber's attended or no-show decision after a visit starts. It is correctable, not automatically inferred from elapsed time.                                                                                                         |
| Access token, or reservation link | A secret carried by a private link for reading and changing one reservation. It is not a barber sign-in or phone proof.                                                                                                                  |
| Phone proof token                 | A reusable secret issued after a correct WhatsApp code; proves control of one number for its verification owner until expiry.                                                                                                            |
| Waitlist entry                    | A request to hear about freed time with a barber, optionally for a day and morning or afternoon. It does not hold a time or guarantee a booking.                                                                                         |
| Reminder                          | A day-before client prompt, by device push, optional automatic WhatsApp or barber-sent WhatsApp. A recorded send claim prevents duplicate automated work; it is not proof the person read it.                                            |
| Notice                            | A stored barber event about a new, cancelled or moved public reservation, or a deduplicated waitlist offer. It is separate from whether a push message arrives.                                                                          |
| Trial and access                  | A stored trial, active or suspended status plus an expiry date. Warnings start five days before expiry, with three days of working grace afterwards; suspension stops access immediately. Payment is arranged outside the app.           |
| Demo                              | One shared fictional account open to visitors, with restricted edits and a daily data reset. Do not enter real private information.                                                                                                      |
| Client record                     | A barber-private view of booking history and a note, grouped by phone or a fallback name; not a client login account.                                                                                                                    |
| Lead time                         | How far ahead a new appointment must start. Different from the cancellation window.                                                                                                                                                      |
| Cancellation window               | How far before the visit a client must cancel or move it.                                                                                                                                                                                |
| Snapshot                          | A saved copy of price or location at booking time, so later edits do not rewrite the original agreement.                                                                                                                                 |
| Photo deletion queue              | A durable list of detached image files still awaiting deletion from image storage.                                                                                                                                                       |
| Push subscription                 | A browser device registration that allows notifications; browser permission and server registration are separate.                                                                                                                        |
| Tenant                            | Another name for the account boundary that keeps one business's records separate from another's.                                                                                                                                         |

## Where to go next

- [System map](map.md): screens, module connections, all database tables and daily jobs, with source references.
- [Book a visit](features/public-booking.md), [prove a phone number](features/phone-verification.md), [manage a reservation](features/manage-booking.md).
- [Set up a business](features/onboarding.md), [services](features/services.md), [hours](features/schedule-availability.md), [profile and photos](features/profile-gallery.md).
- [Run the day](features/agenda.md), [client records](features/clients.md), [waitlist](features/waitlist.md), [reminders and notices](features/reminders-notifications.md).
- [Access and trials](features/access.md), [administrator](features/admin.md), [demo](features/demo.md), [navigation and installation](features/app-shell.md).

The tour uses product language. The linked guides keep the exact source names and evidence as a secondary layer for maintainers.
