# Privacy requests: manual procedure

How TengoLugar answers a request to access, correct, export or delete personal data while there is no self-service. Retention rules: [`data-retention-policy-draft.md`](data-retention-policy-draft.md) (v0.1, not reviewed by a lawyer).

**Status:** minimum operating procedure, pending legal review. Reconciled on 2026-12-14 with the data stored at migration `0039` (backlog [DB-003](../audit/BACKLOG.md#db-003)): deposit receipts, WhatsApp send records, copilot traces, signup and trial phones, rate-limit keys and the backup archive. Self-service and new retention enforcement stay deferred (section 9).

## 1. Who decides

There is one operator today: the owner (founder). Until there is a second person, the owner takes every role below and records each decision in the request log.

| Step                                         | Who approves | Record in the log                     |
| -------------------------------------------- | ------------ | ------------------------------------- |
| Identity is verified                         | Owner        | Method used and date                  |
| Scope (which rows and providers)             | Owner        | Tables and providers searched         |
| Deletion, anonymization or account closure   | Owner        | What was kept and why (section 6)     |
| Refusal or partial answer                    | Owner        | Reason sent to the requester          |
| Telling the business before changing records | Owner        | Date told, or why the business wasn't |

A retention change (a new deadline, a new automatic purge) is not a privacy request: it needs the founder's sign-off and a qualified policy review, then its own change.

## 2. Intake

- Channel: the contact email shown on `/privacidad` ("Tus derechos"). Requests that arrive elsewhere (WhatsApp, through a business) are moved to that email thread.
- Log every request in a private request log (the owner's spreadsheet or password-manager note, never the repository): date received, request type (access, export, rectification, deletion, account closure), requester role (client or professional), verification method, decision, actions taken, date closed. Never copy the data itself into the log.

## 3. Deadlines (to be validated legally)

| Request                         | Deadline (Ley 25.326, art. 14 and 16) |
| ------------------------------- | ------------------------------------- |
| Access / export                 | 10 calendar days                      |
| Rectification, update, deletion | 5 business days                       |

Answer within the deadline even when the answer is a refusal or a request for more information, and explain the reason.

## 4. Verify identity

Never act on a phone number or a name alone: a booking link or a phone number is not proof of who is writing.

- **Client:** ask them to confirm from the same WhatsApp number (send a message to that number and wait for the reply), or to share a booking link `/reserva/{token}` together with a WhatsApp confirmation.
- **Professional or business owner:** the request must come from the email of their Clerk account (check it in the Clerk dashboard). For a shop account, only an `org:admin` of its Clerk organization can close the account.
- A request about someone else's data (a business asking for a client's data, a relative) is refused unless the legal basis is clear.

## 5. Find the data (read-only)

Use the Supabase SQL editor with read-only queries. Phones are stored as `549` + 10 digits. Replace `:phone` with the verified number and `:account` with an account id found in the first query.

### 5.1 A client

```sql
-- Bookings, with the professional and account they belong to.
-- deposit_* columns: amount, transfer alias, private receipt id and rejection reason.
select b.id, b.account_id, p.name as professional, b.starts_at, b.status,
       b.client_name, b.client_phone, b.note, b.cancellation_reason,
       b.deposit_amount, b.deposit_proof_public_id, b.deposit_rejection_reason
from booking b join professional p on p.id = b.professional_id
where regexp_replace(coalesce(b.client_phone, ''), '\D', '', 'g') = :phone;

-- Push devices the client registered for reminders of those bookings
select r.booking_id, r.created_at from booking_reminder r
join booking b on b.id = r.booking_id
where regexp_replace(coalesce(b.client_phone, ''), '\D', '', 'g') = :phone;

-- WhatsApp messages sent about those bookings (no text or full phone: last 3 digits only)
select m.booking_id, m.template, m.outcome, m.phone_last3, m.created_at
from whatsapp_message m join booking b on b.id = m.booking_id
where regexp_replace(coalesce(b.client_phone, ''), '\D', '', 'g') = :phone;

-- Waitlist entries and the notices sent for them
select * from waitlist_entry where client_phone = :phone;
select n.* from waitlist_notice n join waitlist_entry e on e.id = n.entry_id
where e.client_phone = :phone;

-- Notes a professional wrote about the client (client_key = phone digits)
select * from client_note where client_key = :phone;

-- Phone verification rows (codes and proofs are hashed)
select account_id, created_at, expires_at from phone_verification_code where phone = :phone;
select account_id, created_at, expires_at from phone_verification_proof where phone = :phone;

-- In-app notifications of those accounts that name the client
select id, created_at, title, body from notification
where account_id = :account and body ilike '%' || :client_name || '%';
```

### 5.2 A professional or business account

Every table with their `account_id` (`account`, `professional`, `service`, `weekly_schedule`, `schedule_exception`, `professional_photo`, `booking`, `booking_reminder`, `client_note`, `waitlist_entry`, `waitlist_notice`, `notification`, `push_subscription`, `phone_verification_code`, `phone_verification_proof`, `photo_deletion`, `whatsapp_message`, `agenda_copilot_usage`, `agenda_copilot_trace`), plus the rows keyed by their Clerk user:

```sql
select phone, created_at from signup_phone_code  where clerk_user_id = :clerk_user;
select phone, created_at from signup_phone_proof where clerk_user_id = :clerk_user;
select * from trial_phone where phone = :phone;           -- the phone that claimed the free trial
select * from rate_limit where key = 'user:' || :clerk_user;
```

`agenda_copilot_trace` stores copilot calls with client names and free text masked; it is purged after 30 days.

### 5.3 Outside the database

| Where                      | What it holds                                                                                               | Owner action                                                            |
| -------------------------- | ----------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Cloudinary, public assets  | Professional photos and gallery                                                                             | Listed by `professional_photo.public_id` and the account's gallery rows |
| Cloudinary, private assets | Deposit receipts (`booking.deposit_proof_public_id`), pruned 30 days after upload unless still under review | Download only for an access request; delete by public id for a deletion |
| Meta (WhatsApp)            | Messages sent to the client's number                                                                        | Out of our reach once delivered; say so in the answer                   |
| Clerk                      | Professional accounts and shop organizations                                                                | Export from the dashboard; delete the user on closure                   |
| OpenAI (copilot)           | Agenda copilot prompts and replies, which may name clients                                                  | Not retrievable per person from our side; mention it in the answer      |
| Vercel logs, Sentry        | Short-lived request logs and opaque ids; IPs in `rate_limit` keys are purged by cron                        | No per-person action; say so in the answer                              |
| Database backups           | Full copies of every table above (section 8)                                                                | Re-apply deletions after a restore                                      |

## 6. Act

The client's data is held on behalf of the business they booked with. Tell the business before changing its records, unless that would put the client at risk.

- **Access / export:** run the queries in section 5, export the client's own rows to a CSV, remove other people's data and internal ids, and add their deposit receipts if they ask for them. Send it over the same verified channel, delete the local file after delivery and note the delivery date in the log.
- **Rectification:** prefer having the business correct it from the panel (client name on a booking, note). Otherwise one `update` per row, by `id` and `account_id`, inside a transaction.
- **Deletion of a client:** case by case, approved by the owner; no script exists yet. Remove identifiers instead of deleting whole bookings, so the business keeps dates, services and prices without the person:
  1. On their bookings, set `client_name`, `client_phone`, `note` and `cancellation_reason` to `null`, and `access_token` to `null` so the old link stops working.
  2. Delete their deposit receipts in Cloudinary by public id, then set `deposit_proof_public_id` and `deposit_rejection_reason` to `null`. Keep `deposit_amount` and the deposit status: they are the business's financial record.
  3. Delete their `client_note`, `waitlist_entry` (and its `waitlist_notice` rows), `booking_reminder` and phone verification rows.
  4. `whatsapp_message` rows only keep the last 3 phone digits; once the booking has no client data they no longer identify anyone, so keep them for cost accounting.
  5. Edit or delete the `notification` rows that name them.
- **Professional or business account closure:** the privacy page promises to delete the account and its clients' data.
  1. Delete the account's Cloudinary assets first (photos, gallery and every non-null `deposit_proof_public_id`) and clear its pending `photo_deletion` rows: those rows block the account deletion (`on delete restrict`).
  2. Delete the rows inside one transaction, children first, based on the demo reset order (`writeDemoAccount` in `packages/api/src/modules/demo/demo.repository.ts`): `phone_verification_code`, `phone_verification_proof`, `waitlist_notice`, `waitlist_entry`, `notification`, `push_subscription`, `professional_photo`, `client_note`, `booking_reminder`, `booking`, `schedule_exception`, `weekly_schedule`, `service`, `professional`, `photo_deletion`, then `account`. The demo reset omits `booking_reminder` (it cascades from `booking`) and `photo_deletion`. `whatsapp_message`, `agenda_copilot_usage` and `agenda_copilot_trace` go with the account (`on delete cascade`).
  3. Delete `signup_phone_code`, `signup_phone_proof` and the `rate_limit` row of their Clerk user, then the Clerk user (and the organization, for a shop).
  4. Keep the `trial_phone` row (owner decision, 2026-12-14): it holds only the phone and its claim date, so the same number cannot claim a second free trial. Tell the person it is kept and why.

Before any destructive step, confirm that the last daily backup succeeded (section 8), so a mistake can be undone.

## 7. Open decisions (owner)

- **`trial_phone` on account closure** (decided 2026-12-14): kept, also when the closure comes with a request to delete their data, to prevent abuse of the free trial. The legal review must confirm this anti-abuse basis and how long it can be kept.
- **Pre-rotation backup archive.** The 27 backups made before the backup workflow moved to its private repository are kept offline by the owner, encrypted, outside the 30-day rotation. Decide how long they are kept; until then, every deletion in the request log must also be honored if one of them is ever restored.

## 8. Backups

Daily encrypted backups are kept 30 days in a private repository (`docs/production/OPERATIONS_RUNBOOK.md`, "Database backups"); the offline archive is in section 7. A restore can bring deleted data back: after any restore, re-apply every deletion recorded in the request log since the date of the restored dump. Backups do not cover Cloudinary or Clerk, so a deletion there cannot be undone.

## 9. When to replace this procedure

Reopen DB-003 for self-service export or deletion, or for scheduled clean-up, under the conditions in section 6 of the policy draft: before collecting data outside Argentina, before adding new payment providers or sensitive data, or when manual requests stop being rare.

## 10. Dry run (synthetic case)

Walkthrough done on paper on 2026-12-14 against the schema at migration `0039`; no production data was read and no query was run.

A synthetic client, "Cliente Prueba" (`5491100000000`), booked twice with a shop's professional: one booking with a transfer deposit and an approved receipt, one cancelled booking with a WhatsApp cancellation notice. They are on a waitlist and the professional wrote a note about them. They ask by email for a copy of their data and then for its deletion.

1. **Intake and identity:** logged; the owner sends a WhatsApp to `5491100000000` and gets the reply (section 4).
2. **Find:** section 5.1 returns 2 bookings, 1 receipt public id, 1 `whatsapp_message` (`phone_last3` `000`), 1 waitlist entry, 1 note, verification rows and 1 notification naming them. Section 5.3 adds Meta and OpenAI as places we cannot export from.
3. **Export:** CSV of their rows plus the receipt image, sent over the same thread; the answer names Meta and OpenAI.
4. **Delete:** the shop is told; identifiers removed as in section 6 steps 1-5; the receipt is deleted in Cloudinary; the deposit amount stays on the booking; the `whatsapp_message` row stays with only `000`.
5. **Backup:** the deletion date is in the log; a restore from an earlier dump requires repeating step 4.

Gaps the dry run found and fixed in this document: receipts and WhatsApp records were missing, the closure order omitted `booking_reminder` and `photo_deletion`, and queuing photos for deletion before the account delete would block it.
