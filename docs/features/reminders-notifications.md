# Reminders and barber notifications

## What it does

Barbers receive public-booking event notices and can read them later in the bell/history screen. Clients may subscribe one device to a next-day reminder from their private booking link. Eligible clients without push can receive a WhatsApp template or appear in the barber's manual reminder list.

## Flow

1. After public create/cancel/reschedule commits, public booking calls recordNotice -> notification service/repository -> notification, then notifyBarber -> push service/repository -> active push_subscription devices.
2. AgendaTopBar mounts NotificationBell. It polls `notification.unreadCount`; `/agenda/notificaciones` loads paginated `notification.list`. Clicking calls markRead then opens the notice URL; markAllRead updates unread rows.
3. Push controls call `push.publicKey`, subscribe and unsubscribe. PushSync on the agenda layout re-registers an existing browser subscription. Browser subscription keys go to push_subscription.
4. Confirmation/ReservationContainer mounts BookingReminder. `bookingReminder.status`/publicKey use the booking token. Subscribe upserts booking_reminder for the token-resolved booking. Unsubscribe removes only that row, not the shared browser subscription.
5. Daily `/api/cron/booking-reminders` calls sendDueReminders. The reminder service selects tomorrow in each account zone, claims booking.reminderSentAt/reminderChannel, then sends push. If the WhatsApp flag is on, a second pass claims eligible bookings without push and sends Meta's booking_reminder template.
6. ReminderSummary and BookingSheet show reminder state. `booking.reminderList` lists tomorrow's eligible manual contacts; `markReminderSent` records whatsapp_manual on booking without overriding a pending push device.

```mermaid
flowchart TD
  Event[Public booking event committed] --> History[(notification)]
  Event --> Devices[(push_subscription)]
  Devices --> Barber[Barber push]
  History --> Bell[NotificationBell / history]
  Link[Client reservation link] --> Subscribe[bookingReminder.subscribe]
  Subscribe --> Device[(booking_reminder)]
  Cron[Daily cron] --> Claim[(booking reminder claim)]
  Device --> Claim
  Claim --> Push[Client push]
  Push --> Failure[Definite failure releases claim and device]
  Failure --> WhatsApp[WhatsApp API pass if enabled]
  WhatsApp --> Manual[Definite failure returns to manual list]
```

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

- VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT must all be configured. Otherwise publicKey is null and subscriptions fail PRECONDITION_FAILED.
- Barber notices cover client create, cancel and reschedule, not the barber's own panel edits. URL targets `/agenda?fecha=YYYY-MM-DD`. History is written before push; its failure is logged and push still runs.
- One browser endpoint is unique globally for barber push. Moving it to another signed-in barber requires matching p256dh/auth keys. A URL alone cannot transfer it.
- One client device per booking; replacing that device preserves the booking's reminder claim. Rescheduling instead inserts a new booking without copying the old claim and moves the device row. Reminder subscription accepts active-status appointments not yet started; it does not separately check hold expiry in subscribe.
- Cron is 13:00 UTC daily (10:00 Buenos Aires). Candidate query covers the next 48 hours; service keeps local tomorrow. Push candidates have no 48-hour booking-lead requirement; WhatsApp/manual candidates require at least 48 hours between creation and start.
- WhatsApp pass also requires phone, token, no push device, live active booking and no prior reminder. Manual appointments have no token and stay manual. Demo clients and expired accounts are skipped by the WhatsApp pass. Push also skips expired accounts, but has no explicit demo-user check.
- WhatsApp sends in batches of 20, push fan-out uses Promise.all. Client device mutations share 30/IP/fixed hour. Bell polls every 30000 ms while visible. History page defaults to 20, max 50; there is no retention deletion yet.
- Day reminder projection is an object: state sent/push/pending/short_lead, with channel/sentAt for sent. The claim is on booking, not the legacy sentAt column on booking_reminder.

## Edge cases and failure handling

Claims precede sends: concurrent cron runs cannot claim the same reminder twice. Crash after claim can lose a reminder; exactly-once delivery is not promised. A definite failed client push releases its booking claim and deletes its device in one transaction, enabling WhatsApp in the same run or manual contact. Invalid time zone drops a client reminder device and logs it. Unconfirmed timeout keeps the claim/device, avoiding a potentially duplicate fallback.

A definite Meta rejection releases only a whatsapp_api claim; release retries once. Fetch uncertainty keeps it and increments whatsappUnconfirmed. With WhatsApp enabled a failed push lookup does not prevent the WhatsApp pass; with it disabled a push-pass lookup failure can propagate. Missing production WhatsApp credentials fail closed; development logs a nonsensitive reminder marker. Sender logs exclude phone/token/provider free text.

Barber push 404/410 deactivates that device; timeout keeps it. Client unsubscribe leaves the browser subscription usable for other bookings/barber notices. Notification mark-read preserves its first timestamp. Missing/foreign cursors return no rows. Browser iPhone push requires home-screen installation; denied/unsupported/config-off states have UI explanations.

## Security and tenant isolation notes

Barber history/devices use server-resolved accountId/professionalId. Public reminders derive booking id/accountId from a bearer token; follow-up reminder queries use that derived globally unique booking id rather than client ownership input. Daily jobs deliberately scan accounts. Endpoint schemas allow known browser push-provider hosts, not arbitrary server-request URLs. Private VAPID/Meta keys stay server-side. The service worker refuses external navigation URLs. Expired accounts may still mark notices read and unsubscribe barber push.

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
