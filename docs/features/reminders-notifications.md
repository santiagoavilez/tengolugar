# Reminders and barber notifications

## In plain words

A barber can receive device alerts about public bookings and find the same events later in the notice history. A client can request a next-day reminder on one device for a reservation. The daily job tries device push first and, when configured and eligible, WhatsApp; other eligible visits appear in the barber's manual contact list. A recorded send is not a delivery receipt: uncertain sends keep their claim to avoid potentially sending duplicates.

## What it does

Barbers receive public-booking event notices and can read them later in the bell/history screen. Clients may subscribe one device to a next-day reminder from their private booking link. Eligible clients without push can receive a WhatsApp template or appear in the barber's manual reminder list.

## Professional cancellation notice

When a professional cancels an appointment, they can enter an optional 200-character reason without links. After cancellation, the agenda removes the booking and keeps the result sheet open. It confirms an automatic WhatsApp notice if Meta accepted the send; otherwise it can offer a draft when the client has a valid Argentine WhatsApp number. The draft uses the saved reason, opens the professional's WhatsApp, and does not send by itself.

- **Automatic:** only a future appointment from the public booking flow (`createdBy IS NULL` and an access token), cancelled by the professional, with a client phone, account access that has not expired, and a non-demo professional. Customer cancellations and manual appointments never trigger the paid notice.
- **At most once:** the API cancels first and claims `cancellation_notice_sent_at` with a scoped update before sending. A refusal or local dry run clears the claim. A timeout (5 seconds), dropped connection, or ambiguous gateway failure keeps it. These outcomes do not roll back cancellation or schedule another automatic send. The initial unconfirmed result may still offer a draft, which can duplicate an unconfirmed notice. A cancellation retry or lost update race suppresses the draft if the stored claim is set.
- **Rare retry edge case:** if a retry arrives while the first send is still in flight, it reports the notice as sent and offers no draft. If Meta then refuses the first send and the claim is released, the retry leaves the client without an automatic notice or a manual draft. The professional can still message the client from the client record.
- **Setup:** apply migration `0032_booking_cancellation_notice`. Auto-send uses the existing server-only `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_ACCESS_TOKEN`, independent of the booking-code flag. Submit [the template](../whatsapp-templates.md) for approval. Without credentials, development logs a dry run and production logs a failed send; both leave the manual option available.
- **Local smoke test:** start the app with `pnpm dev:local` against a local migrated database without Meta credentials. Cancel a future appointment with a valid client number and an optional reason. Check that the slot reopens and **Avisar por WhatsApp** contains the booking date, time, reason (if given) and public link. Do not use real contact details.

## WhatsApp sends and estimated cost

The `whatsapp_message` log records each Meta Cloud API attempt: booking, waitlist, signup and profile verification codes, reminders, and professional cancellation notices. It stores the template, only the phone's last three digits, the Meta message ID when returned, and the outcome. A signup send has no account before onboarding; a profile verification send is attributed to the signed-in professional's account. Attempts without credentials (including development dry runs) and manual `wa.me` messages are not logged. Deleting a booking keeps the send but clears its booking link.

In **Admin → WhatsApp (mes)**, each account's current UTC calendar month includes Meta-accepted sends and unconfirmed attempts (e.g. timeouts or HTTP 408 and 5xx on cancellation). Other non-2xx cancellation responses are failed and excluded. Reminders and codes retain their existing behavior: a non-2xx response is failed and excluded. These are estimates, not billed charges or delivery confirmations; delivery status webhooks are not tracked. If the costs cannot be loaded, the accounts table still opens and shows a dash instead of a zero estimate. To change the estimate for future sends, update `ESTIMATED_COST_USD` in `packages/api/src/lib/whatsapp-message-log.ts`. Card taxes are not included.

## Flow

### What the person sees

```mermaid
flowchart TD
A["Client opens visit or barber opens notices"] --> B{"Enable device notifications?"}
B -->|Yes| C{"Browser supported, permitted and server configured?"}
C -->|No| D["Show explanation; use available manual contact"]
C -->|Yes| E["Register device"]
B -->|No| F["Keep reading without push"]
E --> G["Tomorrow reminder job or new booking event"]
G --> H{"Send result?"}
H -->|Success| I["Notification may arrive on device"]
H -->|Uncertain| J["Keep claim; no duplicate fallback"]
H -->|Definite reminder failure| K["Release claim and device; eligible WhatsApp fallback"]
F --> L["Barber reads and marks notice history"]
```

### Implementation trace

1. The notification history and unread bell use the notice API, `notification.list` and `notification.unreadCount`. Reading history is separate from enabling the barber's browser devices through the push API.

2. A client enables a next-day device reminder from the private reservation page. Reminder actions resolve the booking from its private token, store one device and do not turn that client into a signed-in user.

3. The daily job reads candidate visits, keeps those occurring tomorrow in each business timezone, and atomically claims before sending. It attempts push first; eligible visits without a push device may then use configured automatic WhatsApp.

4. Manual reminder lists are part of the barber's booking API. Marking a manual reminder records a send claim but does not send WhatsApp itself. Read flags, barber devices and client send claims are different records with different lifecycle rules.

### Technical sequence

The UI is the screen; the router validates requests and identity; the service applies business rules; the repository performs scoped reads and writes; the database stores and constrains them. Extra participants are explicitly wired collaborators, not necessarily separate deployments.

```mermaid
sequenceDiagram
  participant UI as Reminder toggle or notices
  participant Router as Reminder router
  participant Service as Reminder service
  participant Repository as Reminder repository
  participant DB as Postgres
  participant Cron as Authenticated daily cron
  participant Push as Web Push
  participant Meta as Meta WhatsApp

UI->>Router: Subscribe reservation device with private token
Router->>Service: Validate device and token
Service->>Repository: Resolve booking
Repository->>DB: Token lookup
alt Not upcoming active appointment or push unavailable
  Service-->>UI: Refuse subscription
else Eligible
  Service->>Repository: Upsert one device
  Repository->>DB: Persist without resetting send claim
  Service-->>UI: Reminder on
end
Cron->>Service: Send due reminders
Service->>Repository: Read local-tomorrow visits and claim each
Repository->>DB: Guard reminder claim on booking
Service->>Push: Send claimed push
alt Definite failure
  Service->>Repository: Release claim and delete device
  Repository->>DB: Atomic cleanup
else Unconfirmed send
  Note over Service,DB: Keep claim and device
else Successful send
  Note over Service,DB: Keep claim, not proof of reading
end
opt WhatsApp configured and eligible without push
  Service->>Repository: Claim WhatsApp
  Repository->>DB: Guard unclaimed booking and channel
  Service->>Meta: Send template
  alt Definite rejection
    Service->>Repository: Release WhatsApp claim
    Repository->>DB: Clear matching channel claim
  else Success or uncertainty
    Note over Service,DB: Keep claim
  end
end
Note over UI,Router: Barber history uses its own notice service and repository
```

Source trace: `packages/api/src/modules/booking-reminder/booking-reminder.service.ts`, `packages/api/src/modules/booking-reminder/booking-reminder.repository.ts`, `packages/api/src/modules/push/push.service.ts`, `packages/api/src/modules/notification/notification.service.ts`.

### Barber event history and device delivery

This second sequence is independent of the client reminder job. A stored unread event can exist even if no device receives a push.

```mermaid
sequenceDiagram
  participant UI as Barber notice screen
  participant Router as Notification or push router
  participant Service as Notice and push services
  participant Repository as Notice and device repositories
  participant DB as Postgres
  participant Event as Committed public booking action
  participant Push as Web Push
  Event->>Service: Record booking event before push
  Service->>Repository: Insert durable unread notice
  Repository->>DB: Scoped insert
  alt History insert fails
    Service-->>Event: Log failure without undoing booking
  else Saved
    DB-->>Service: Notice persisted
  end
  Event->>Service: Notify barber devices
  Service->>Repository: Read active devices
  Repository->>DB: Scoped lookup
  Service->>Push: Send to each registered device
  alt Device gone
    Service->>Repository: Deactivate device
    Repository->>DB: Set active flag false
  else Timeout or nongone failure
    Note over Service,DB: Log and retain device, booking stays saved
  else Success
    Note over Service,UI: Device may display the message
  end
  UI->>Router: List history and unread count
  Router->>Service: Resolved business and barber
  Service->>Repository: Read scoped notices
  Repository->>DB: Newest-first query
  Service-->>UI: History and unread count
  UI->>Router: Mark one or all read
  Router->>Service: Scoped read action
  Service->>Repository: Set first-read timestamp only when unread
  Repository->>DB: Guarded update
```

Source trace: `packages/api/src/modules/public-booking/public-booking.service.ts`, `packages/api/src/modules/notification/notification.service.ts`, `packages/api/src/modules/notification/notification.repository.ts`, `packages/api/src/modules/push/push.service.ts`, `packages/api/src/modules/push/push.repository.ts`.

## Reminder sending lifecycle

The stored state is the booking send timestamp and channel; successful delivery and uncertainty are explanatory outcomes, not separate database statuses. Claims precede network calls, so a crash after claiming can lose a reminder. A definite failed push drops its device and releases its claim; a definite WhatsApp rejection releases only its matching channel claim. Rescheduling creates a different booking with a fresh claim while moving the device.

```mermaid
stateDiagram-v2
state "Unclaimed reminder" as Unclaimed
state "Claim retained as sent or uncertain" as Claimed
[*] --> Unclaimed: Booking created
Unclaimed --> Claimed: Cron claims push or automatic WhatsApp
Unclaimed --> Claimed: Barber marks manual WhatsApp sent
Claimed --> Claimed: Provider succeeds or outcome uncertain
Claimed --> Unclaimed: Definite push failure releases claim and device
Claimed --> Unclaimed: Definite Meta rejection releases WhatsApp claim
```

| Transition                                      | Source evidence                                                                                                                                                |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| New booking has no claim                        | `packages/db/src/schema/booking.ts:80`                                                                                                                         |
| Cron claim before sending                       | `packages/api/src/modules/booking-reminder/booking-reminder.repository.ts:125`; `packages/api/src/modules/booking-reminder/booking-reminder.repository.ts:227` |
| Manual claim                                    | `packages/api/src/modules/booking/booking.repository.ts:466`                                                                                                   |
| Success or uncertainty retains claim            | `packages/api/src/modules/booking-reminder/booking-reminder.service.ts:200`; `packages/api/src/modules/booking-reminder/booking-reminder.service.ts:188`       |
| Definite push failure releases claim and device | `packages/api/src/modules/booking-reminder/booking-reminder.repository.ts:149`                                                                                 |
| Definite Meta failure releases matching claim   | `packages/api/src/modules/booking-reminder/booking-reminder.service.ts:270`; `packages/api/src/modules/booking-reminder/booking-reminder.repository.ts:243`    |

## Barber push subscription lifecycle

This is the server device registration, not browser permission state. A device URL is globally unique; moving it to another barber requires the same encryption keys. Other send errors and uncertain timeouts retain the registration. No automatic reactivation happens merely because the browser permission remains granted.

```mermaid
stateDiagram-v2
state "No registration yet" as Absent
state "Active device registration" as Active
state "Inactive device registration" as Inactive
[*] --> Absent: Before first registration
Absent --> Active: Subscribe with configured sender
Active --> Active: Resubscribe with matching keys
Active --> Inactive: Unsubscribe or provider says device gone
Inactive --> Active: Subscribe again with matching keys
Active --> Active: Timeout or other nongone failure
```

| Transition                                       | Source evidence                                                                                           |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| Creation, resubscription and reactivation        | `packages/api/src/modules/push/push.repository.ts:25`                                                     |
| Explicit unsubscribe                             | `packages/api/src/modules/push/push.service.ts:53`; `packages/api/src/modules/push/push.repository.ts:54` |
| Gone device deactivation; uncertainty retains it | `packages/api/src/modules/push/push.service.ts:72`                                                        |

## Client reminder device lifecycle

Unlike the barber device flag, this is a row attached to one booking and physically deleted on unsubscribe or failure. Replacing the device does not reset a booking send claim. Moving the booking carries this row to the replacement. Browser push subscription can still exist after the reminder row is removed.

```mermaid
stateDiagram-v2
state "No reminder device row" as Off
state "One device attached" as On
[*] --> Off: Before opt-in
Off --> On: Subscribe for active future appointment
On --> On: Replace device or move booking
On --> Off: Unsubscribe
On --> Off: Definite push failure or invalid timezone
On --> On: Send success or uncertainty
```

| Transition                          | Source evidence                                                                                                                                             |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Opt-in and replacement              | `packages/api/src/modules/booking-reminder/booking-reminder.service.ts:100`; `packages/api/src/modules/booking-reminder/booking-reminder.repository.ts:57`  |
| Device moves on reschedule          | `packages/api/src/modules/public-booking/public-booking.repository.ts:363`                                                                                  |
| Opt-out                             | `packages/api/src/modules/booking-reminder/booking-reminder.service.ts:115`                                                                                 |
| Failure cleanup or invalid timezone | `packages/api/src/modules/booking-reminder/booking-reminder.repository.ts:149`; `packages/api/src/modules/booking-reminder/booking-reminder.service.ts:163` |
| Success or uncertainty keeps device | `packages/api/src/modules/booking-reminder/booking-reminder.service.ts:200`; `packages/api/src/modules/booking-reminder/booking-reminder.service.ts:188`    |

## Barber notice lifecycle

Notice history is independent of push delivery and reminder claims. Reading a notice preserves the first read timestamp; there is no mark-unread action or retention cleanup in this module.

```mermaid
stateDiagram-v2
state "Unread notice" as Unread
state "Read notice" as Read
[*] --> Unread: Record public booking event
Unread --> Read: Mark read or mark all read
Read --> Read: Repeat marking preserves first timestamp
```

| Transition                        | Source evidence                                                                                                                              |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| New unread notice                 | `packages/api/src/modules/notification/notification.repository.ts:13`; `packages/db/src/schema/notification.ts:28`                           |
| Read and idempotent repeated read | `packages/api/src/modules/notification/notification.repository.ts:68`; `packages/api/src/modules/notification/notification.repository.ts:86` |

## Key files

| File                                                                               | Role                                                                   |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `packages/api/src/modules/notification/notification.service.ts`                    | Durable notice write, cursor page and read operations.                 |
| `packages/api/src/modules/notification/notification.repository.ts`                 | Account/barber-scoped queries; newest-first index-compatible ordering. |
| `packages/api/src/modules/push/push.service.ts`                                    | Barber device subscribe/unsubscribe and non-fatal fan-out.             |
| `packages/api/src/modules/push/push.repository.ts`                                 | Same-key endpoint transfer guard and device ownership.                 |
| `packages/api/src/modules/booking-reminder/booking-reminder.service.ts`            | Tomorrow filter, claims, channel fallback and results.                 |
| `packages/api/src/modules/booking-reminder/booking-reminder.repository.ts`         | Booking claims and transactional definite-push-failure release.        |
| `packages/api/src/lib/web-push-sender.ts`                                          | 3000 ms sender wait and 24-hour push TTL.                              |
| `packages/api/src/lib/whatsapp-reminder-sender.ts`                                 | Meta Graph v25.0 utility template, es_AR, 10000 ms abort signal.       |
| `apps/nextjs/src/app/_components/booking-reminder.tsx`                             | Client reminder opt-in UI.                                             |
| `apps/nextjs/src/app/agenda/_components/notifications/notifications-container.tsx` | History, load-more, mark-read and push settings.                       |
| `apps/nextjs/src/app/agenda/_components/reminder-summary.tsx`                      | Barber manual contact list.                                            |
| `apps/nextjs/src/lib/use-push-notifications.ts`                                    | Browser permission, subscribe, disable and resync.                     |
| `apps/nextjs/public/sw.js`                                                         | Displays push; opens/focuses same-origin URL.                          |
| `apps/nextjs/src/app/api/cron/booking-reminders/route.ts`                          | Secret-authenticated cleanup and sending pipeline.                     |

## Business rules and limits

Rule anchors: `packages/api/src/modules/booking-reminder/booking-reminder.repository.ts:125`, `packages/api/src/modules/booking-reminder/booking-reminder.repository.ts:149`, `packages/api/src/modules/booking-reminder/booking-reminder.service.ts:296`.

- VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must all be configured. Otherwise public push-key query (`publicKey`) is null and subscriptions fail unmet-prerequisite error (`PRECONDITION_FAILED`).
- Barber notices cover client create, cancel and reschedule, not the barber's own panel edits. URL targets `/agenda?fecha=YYYY-MM-DD`. History is written before push; its failure is logged and push still runs.
- One browser endpoint is unique globally for barber push. Moving it to another signed-in barber requires matching device encryption keys. A URL alone cannot transfer it.
- One client device per booking; replacing that device preserves the booking's reminder claim. Rescheduling instead inserts a new booking without copying the old claim and moves the device row. Reminder subscription accepts active-status appointments not yet started; it does not separately check hold expiry in subscribe.
- Cron runs every hour (`0 * * * *`). Candidate query covers the next 48 hours; `reminderDue` keeps tomorrow's bookings from 10:00 local the day before, today's from 09:00 when at least 2 h after the run's hour, and nothing from 21:00 local on. There is no booking-lead rule for any channel.
- A booking booked too late for every remaining run (for example after 20:00 for before 11:00 tomorrow, or under about 3 h ahead today) gets no automatic reminder. `reminderWindowLeft` detects it: the agenda shows "Pendiente: recordale por WhatsApp" even with a push device, and the manual list (`booking.reminderList`, from now to the end of tomorrow) includes it; marking it claims over the device.
- Both claims (push and WhatsApp API) recheck that the booking is still active, and the push claim that the device still belongs to that booking, so a booking cancelled or rescheduled after the cron read its list is never reminded with the old time.
- WhatsApp pass also requires phone, token, no push device, live active booking and no prior reminder. Manual appointments have no token and stay manual. Professionals without a WhatsApp number (no digits) are skipped before claiming, logged with the booking id, and stay in the manual list. Demo clients and expired accounts are skipped by the WhatsApp pass. Push also skips expired accounts, but has no explicit demo-user check.
- One WhatsApp attempt per booking: `listWhatsAppDue` skips a booking that already has a `failed` `booking_reminder_v2` row in `whatsapp_message`, so a send Meta refused stays in the manual list instead of being retried (and maybe billed) every hour. `claimWhatsApp` checks the same thing, so a run that listed the booking before another run's refusal cannot claim it.
- A reminder push carries a TTL of the time left until the booking start, at most one day, measured at dispatch (`ttlSeconds` on `PushSenderPort.send`; other pushes keep one day): a phone that comes online after the appointment never gets it, and a "Mañana" notice never arrives on the day itself.
- `reminderWindowLeft` counts the current hour's run during its first 5 minutes (`CURRENT_RUN_GRACE_MS`): the cron may not have run yet, and the push booking it will remind must not show as manual meanwhile.
- The manual list (`ReminderSummary`) refetches every minute, so a booking the hourly run reminded leaves it; a tap that loses to an automatic reminder shows «Este turno ya tiene un recordatorio automático en curso.» (an automatic attempt, not a confirmed delivery). `markReminderSent` records nothing for a cancelled booking or a lapsed deposit hold. A tap within the minute after the run can still open WhatsApp for an already reminded client (the link opens before the server answers).
- Monthly bucket per plan (`odd/tasks/plans.md`, S3): every WhatsApp send of an account (booking and waitlist codes, reminders, cancellation notices) draws from one bucket of `PLAN_LIMITS[plan].whatsapp` messages per UTC calendar month (the month /admin shows): Free 0, Básico 80, Pro 200 (a running trial is Pro). It counts `whatsapp_message` rows of every template with outcome sent or unconfirmed (`lib/whatsapp-budget.ts`; the reminder pass reads `countWhatsAppMessages` once per run). Past the bucket the reminder pass skips the booking; it has no push device, so it already sits in the barber's manual list. Slots are reserved before the parallel claim and given back on a lost claim or a refused send, so a returned slot only reaches a later batch or the next hourly run. The count is read once per run, so it is a soft cap: two overlapping deliveries of the same cron could each spend the slots left (Vercel may deliver a cron twice); an atomic per-account counter would make it exact.
- The `booking_reminder_v2` utility template (`es_AR`) takes seven body parameters: client name, service name, local date (fixed Spanish weekday names, e.g. "martes 25/11", no leading "el"), local HH:MM, professional name, place, and professional WhatsApp ("+" + only the digits of the stored number). Client/service names and place are trimmed to single-line values. Empty client/service names fall back to "cliente"/"atención"; place uses the booking address, then location name, then "el local". URL button index 0 keeps the booking access token.
- WhatsApp sends in batches of 20, push fan-out uses parallel task fan-out (`Promise.all`). Client device mutations share 30/IP/fixed hour. Bell polls every 30000 ms while visible. History page defaults to 20, max 50; there is no retention deletion yet.
- Day reminder projection is an object: state sent/push/pending, with channel/sentAt for sent; push only while a run is left to send it. The claim is on booking, not the legacy device send timestamp (`sentAt`) column on client reminder device table (`booking_reminder`).

## Edge cases and failure handling

Claims precede sends: concurrent cron runs cannot claim the same reminder twice. Crash after claim can lose a reminder; exactly-once delivery is not promised. A definite failed client push releases its booking claim and deletes its device in one transaction, enabling WhatsApp in the same run or manual contact. Invalid time zone drops a client reminder device and logs it. Unconfirmed timeout keeps the claim/device, avoiding a potentially duplicate fallback.

A definite Meta rejection releases only a automatic WhatsApp claim channel (`whatsapp_api`) claim; release retries once. Fetch uncertainty keeps it and increments uncertain WhatsApp send counter (`whatsappUnconfirmed`). With WhatsApp enabled a failed push lookup does not prevent the WhatsApp pass; with it disabled a push-pass lookup failure can propagate. Missing production WhatsApp credentials fail closed; development logs a nonsensitive reminder marker. Sender logs exclude phone/token/provider free text.

Barber push 404/410 deactivates that device; timeout keeps it. Client unsubscribe leaves the browser subscription usable for other bookings/barber notices. Notice mark-read preserves its first timestamp. Missing/foreign cursors return no rows. Browser iPhone push requires home-screen installation; denied/unsupported/config-off states have UI explanations.

## Security and tenant isolation notes

Barber history/devices use server-resolved business and barber ownership ids. Public reminders derive booking id and derived business ownership id from a bearer token; follow-up reminder queries use that derived globally unique booking id rather than client ownership input. Daily jobs deliberately scan accounts. Endpoint schemas allow known browser push-provider hosts, not arbitrary server-request URLs. Private VAPID/Meta keys stay server-side. The service worker refuses external navigation URLs. Expired accounts may still mark notices read and unsubscribe barber push.

Unverified: production delivery, device permission behavior and Meta template approval need live-provider/device checks; source code alone cannot prove them.

## Tests that cover it

- `packages/api/src/modules/booking-reminder/__tests__/booking-reminder.service.test.ts`
- `packages/api/src/modules/booking-reminder/__tests__/booking-reminder.repository.integration.test.ts`
- `packages/api/src/modules/booking-reminder/__tests__/booking-reminder.whatsapp.test.ts`
- `packages/api/src/modules/push/__tests__/push.repository.integration.test.ts`
- `packages/api/src/modules/notification/__tests__/notification.repository.integration.test.ts`
- `apps/nextjs/src/app/agenda/__tests__/notifications-container.test.tsx`
- `apps/nextjs/src/app/_components/__tests__/booking-reminder.test.tsx`
- `apps/nextjs/src/__tests__/sw-push.test.ts`
- `apps/nextjs/src/app/api/cron/booking-reminders/__tests__/route.test.ts`
- `apps/nextjs/e2e/reminders.spec.ts`

## Related ADRs/docs

[Map](../map.md), [manage booking](manage-booking.md), [waitlist](waitlist.md), [installation/help](app-shell.md), [access](access.md), [web guidance](../../apps/nextjs/CLAUDE.md).

Past the plan's bucket (and always on Free): the public booking and the waitlist ask no WhatsApp code (`profile.phoneCodeRequired` false, as on the demo), and a professional's cancellation sends no automatic notice (the result sheet offers the `wa.me` draft). No booking or cancellation fails because of the bucket. The signup code is not counted against an account: it runs before the account exists. Count-then-send is not serialized, so parallel sends can pass the bucket by a few messages.
