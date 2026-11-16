# Privacy requests: manual procedure

How TengoLugar answers a request to access, correct or delete personal data while there is no self-service (backlog DB-003, deferred). Retention rules: [`data-retention-policy-draft.md`](data-retention-policy-draft.md) (v0.1, not reviewed by a lawyer).

**Status:** minimum operating procedure, pending legal review. Deadlines and roles below come from the policy draft and must be confirmed before real clients' data is collected at scale.

## 1. Intake

- Channel: the contact email shown on `/privacidad` ("Tus derechos"). Requests arriving elsewhere (WhatsApp, a barber) are moved to that email thread.
- Log every request in a private request log (owner's spreadsheet or password manager note, never the repository): date received, request type (access, rectification, deletion, account closure), requester role (client or barber), verification method, decision, actions taken, date closed. Do not copy the data itself into the log.

## 2. Deadlines (to be validated legally)

| Request                         | Deadline (Ley 25.326, art. 14 and 16) |
| ------------------------------- | ------------------------------------- |
| Access / export                 | 10 calendar days                      |
| Rectification, update, deletion | 5 business days                       |

Answer within the deadline even when the answer is a refusal or a request for more information; explain the reason.

## 3. Verify identity

Never act on a phone number or name alone: a booking link or a phone number is not proof of who is writing.

- **Client:** ask them to confirm from the same WhatsApp number (send a message to that number and wait for the reply), or to share a booking link `/reserva/{token}` together with a WhatsApp confirmation.
- **Barber:** the request must come from the email of their Clerk account (check it in the Clerk dashboard).
- A request about someone else's data (a barber asking for a client's data, a relative) is refused unless the legal basis is clear.

## 4. Find the data (read-only)

Use the Supabase SQL editor (read-only queries only). Phones are stored as `549` + 10 digits. Replace `:phone` with the verified number.

```sql
-- Bookings, with the barber and account they belong to
select b.id, b.account_id, p.name as barber, b.starts_at, b.status, b.client_name, b.client_phone, b.note
from booking b join professional p on p.id = b.professional_id
where regexp_replace(coalesce(b.client_phone, ''), '\D', '', 'g') = :phone;

-- Waitlist entries
select * from waitlist_entry where client_phone = :phone;

-- Barber notes about the client (client_key = phone digits)
select * from client_note where client_key = :phone;

-- Phone verification rows (codes and proofs are hashed)
select account_id, created_at, expires_at from phone_verification_code where phone = :phone;
select account_id, created_at, expires_at from phone_verification_proof where phone = :phone;
```

Also check: `notification.body` of the barbers found above (it contains the client's name), `booking_reminder` rows of those bookings (push device), and, for a barber, every table with their `account_id`.

Outside the database: Meta (WhatsApp messages sent), Clerk (barber accounts), Cloudinary (barber photos only), Vercel logs (short retention, no client data by design) and Sentry (opaque ids only, no client PII).

## 5. Act

The client's data is held on behalf of the barber they booked with. Tell the barber(s) involved before changing their records, unless that would put the client at risk.

- **Access / export:** run the queries above, export the client's own rows to a CSV, remove other people's data and internal ids, and send it over the same verified channel. Delete the local file after delivery and note the delivery date in the log.
- **Rectification:** prefer having the barber correct it from the panel (client name on a booking, note). Otherwise one `update` per row, by `id` and `account_id`, inside a transaction.
- **Deletion of a client:** case by case, approved by the owner; no script exists yet (DB-003B). Before deleting, confirm what must be kept (for example bookings with payments, when deposits exist). Prefer removing identifiers (`client_name`, `client_phone`, the `client_note`, waitlist entries, verification rows) over deleting whole bookings, so the barber's history keeps dates, services and prices without the person.
- **Barber account closure:** the privacy page promises to delete the account and its clients' data. Delete inside one transaction, children first, in the order used by the demo reset (`replaceDemoAccount` in `packages/api/src/modules/demo/demo.repository.ts`): `phone_verification_code`, `phone_verification_proof`, `waitlist_notice`, `waitlist_entry`, `notification`, `push_subscription`, `professional_photo`, `client_note`, `booking`, `schedule_exception`, `weekly_schedule`, `service`, `professional`, then `account`. Queue their Cloudinary photos for deletion and delete the Clerk user.

Before any destructive step, confirm the last daily backup succeeded (Actions, "DB backup") so a mistake can be undone.

## 6. Backups

Backups are kept 30 days (`OPERATIONS_RUNBOOK.md`, "Database backups"). A restore can bring deleted data back: after any restore, re-apply every deletion recorded in the request log in the last 30 days.

## 7. When to replace this procedure

Reopen DB-003 (self-service export/deletion, scheduled clean-up) under the conditions in section 6 of the policy draft, in particular before collecting data outside Argentina, adding payments or sensitive data, or when manual requests stop being rare.
