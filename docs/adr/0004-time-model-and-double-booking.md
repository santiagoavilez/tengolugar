# ADR 0004: Time model and double booking

Status: accepted (2026-11-04).

## Context

- The product is an appointment book for barbers in Argentina (and later other zones). Two things must be right: what "09:00" means on a given day, and that two clients can never hold the same chair at the same time, even when both tap "book" in the same second.
- Clocks change: some target zones observe DST (the engine is tested with Santiago, which does). A recurring shift that is stored as an instant would drift by an hour twice a year.
- The availability engine is computed from a snapshot of schedules, exceptions and bookings. Between "the client sees a slot" and "the client confirms" anything can change.

## Decision

**Time model**

- Recurring wall-clock rules (weekly shifts, the slot grid) are stored as `dayOfWeek` (0 = Sunday) plus `startMinute` / `endMinute` (minutes since local midnight, `0..1440`, `start < end`), and interpreted in the account's IANA `timezone`.
- Anything that happens at a point in time (bookings, schedule exceptions, hold expiry) is a `timestamptz` instant.
- Ranges are half-open `[start, end)`: touching intervals do not overlap. Two shifts on one day may touch (09:00-13:00 + 13:00-18:00); overlapping shifts are rejected by the API.
- Only the pure availability engine converts wall-clock to instants. DST: a wall-clock time that does not exist is skipped; a repeated hour is offered once, at its first occurrence.
- Timestamps go into Drizzle `sql` templates only as `.toISOString()` with `::timestamptz`; a raw `Date` breaks on one of the two drivers (node-postgres locally, postgres.js on the Supabase pooler).

**Double booking**

- Postgres is the source of truth: `booking_no_overlap` is `EXCLUDE USING gist (professional_id WITH =, tstzrange(starts_at, ends_at, '[)') WITH &&) WHERE status IN ('pending_deposit', 'confirmed')`, enabled by `btree_gist` in a hand-written migration.
- The engine is pure and advisory: it proposes slots, it never reserves them.
- Phase 2 inserts the booking and relies on the constraint: SQLSTATE `23P01` means "slot taken" (for any-barber requests, try the next candidate first).
- Cancelled, completed and no-show bookings do not block. A `pending_deposit` row blocks in the database until it is cancelled, even after `holdExpiresAt` (the engine already ignores expired holds, the constraint does not), so the application must cancel expired holds.

## Consequences

- Correct under concurrency without locks or retries in application code; covered by a 10-way concurrent insert test on a real database.
- Schedules survive DST changes untouched; the cost is the conversion logic, isolated and unit-tested in the engine.
- The constraint is per barber. A rule that spans barbers (a shared chair or room) would need a new constraint on that resource.
- Expired deposit holds must be cancelled by the application (a job or a lazy check before insert) or they keep blocking the slot in Postgres; the constraint alone does not expire them.
- Queries that compare instants must stay half-open or they will reject back-to-back slots.

## Alternatives considered

- **Application-level overlap check** (select, then insert): rejected. It races: two requests both see the slot free and both insert. Fixing it needs serializable transactions or advisory locks with retries, and every future code path that writes bookings must remember to do it. A constraint cannot be forgotten.
- **`date` + hour columns, as Fulbbo does** (one row per hour of a court): rejected. It fixes the grid at one hour, cannot represent 30-minute or variable-length services, and a multi-slot booking needs several rows kept consistent. It also leaves the timezone implicit.
- **Storing shifts as instants for a given week**: rejected. Needs a generator job, and a DST change or a schedule edit forces rewriting future rows.
