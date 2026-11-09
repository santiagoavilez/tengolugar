# Review fixes for slices 1–4 of the real agenda

## Objective

Fix every finding that the native gentle-ai review (lens: reliability) reported on slices 1–4 (#17, #18, #19, #20), before slice 5 (deposit) starts.

## Why

- All five candidates were approved, with non-blocking findings.
- The deposit slice touches the same booking rows and cancel flows, so the gaps compound if left in place.

## Scope and constraints

- Branch `fix/review-findings`, stacked on `feat/public-booking` (#20).
- No new tables. A migration is allowed only if a fix strictly needs one.
- TDD: strict. Runners: `pnpm --filter <pkg> test`, `pnpm test:integration`, `pnpm test:e2e`. Each fix gets a RED test first.
- User-facing messages stay in Spanish; code and docs in English.
- Route: delegated direct, with one writer. Trigger: writer, since there are 2+ non-trivial files across `packages/api`, `packages/db` and `apps/nextjs`.

## Tasks

### API (`packages/api`, `packages/db`)

- [x] T1 `booking.cancel`, `createBlock` and `createAppointment` return an explicit shape, never the raw row. `accessToken` and the deposit columns must not reach the client (3a R3-raw-row-returned).
- [x] T2 `markCancelled` guards the status inside the UPDATE, so `completed` and `no_show` cannot be cancelled by a race (3a R3-cancel-status-race).
- [x] T3 `publicBooking.cancel`: when the guarded update loses a race, re-read the booking. If it is now cancelled, return the cancelled view instead of BAD_REQUEST (4 R3-cancel-race-not-idempotent).
- [x] T4 Make the 2-per-phone limit atomic: count and insert in the same transaction, serialized per (professional, phone) (4 R3-phone-limit-nonatomic).
- [x] T5 The public-booking router test asserts the `BAD_REQUEST` code for malformed input. The `[slug]` page's mapping from BAD_REQUEST to 404 gets a test (4 R3-router-test-weak-assertions).
- [x] T6 The service name and price schemas reuse or match the shared `NAME` and `MONEY` validators, and a test proves the accept/reject boundaries (1 R3-schema-parity-unproved).
- [x] T7 The schedule messages stay in Spanish on purpose: user-facing errors are in Spanish by project rule. Verify that no consumer or test matches the old English strings, and record the decision (2 R3-schema-messages-changed).

### Web (`apps/nextjs`)

- [x] T8 `services-container`: when `account.me` fails, show the error state, not an endless skeleton (1 R3-me-error-infinite-skeleton).
- [x] T9 `services-container`: the deactivate/reactivate toggle is disabled while `setActive` is pending (1 R3-setactive-no-pending-guard).
- [x] T10 `schedule-container`: mutation errors show a readable Spanish message, not the serialized zod payload (2 R3-toast-zod-message).
- [x] T11 `schedule-container`: "today", the date-input min and the 90-day window refresh after local midnight (2 R3-stale-now).
- [x] T12 `day-timeline`: an exception outside the visible window is not drawn at the wrong time (3b R3-exception-outside-window).
- [x] T13 `day-timeline`: slot keys are unique on a DST fall-back day; key by instant, not by label (3b R3-duplicate-slot-keys).
- [x] T14 The `day-agenda-container` test asserts that "Hoy" pushes the pathname without `?fecha=` (3b R3-hoy-drop-untested).
- [x] T15 `create-dialog`: switching tabs clears the server error from the other tab (3b R3-stale-server-error-on-tab).

## Acceptance

- Every task has a test that fails without the fix.
- `pnpm format && pnpm lint && pnpm typecheck && pnpm test && pnpm build`, `pnpm test:integration` and `pnpm test:e2e` are green.
- After each work-unit commit, run the gentle-ai review preflight.

## Progress

### Web commit (T8-T15), 7052fc9

- T8: RED observed ("shows the error state, not a skeleton, when the me query fails"). Error branch now checks `me.isError || services.isError` before the skeleton.
- T9: RED observed ("disables the toggles while a deactivate is pending"). `ServiceList` takes `isToggling`; both toggles are disabled while `setActive` is pending.
- T10: RED observed (schedule container test with a zod-shaped TRPCClientError). The errorFormatter in `packages/api/src/trpc.ts` exposes `data.zodError = flatten()`; new helper `lib/trpc-error.ts` (`errorMessage`, unit tested) is used by schedule, services and day containers (the same `error.message` pattern existed there).
- T11: RED observed ("moves the 90-day window after local midnight without a reload", Date-only fake timers). `now` is state refreshed every 60 s and on `visibilitychange`; the range is memoized on `[today, timeZone]`.
- T12: RED observed ("does not draw exceptions that fall outside the visible rows"). Chose to skip non-intersecting exceptions (`intersectsWindow` in `lib/agenda-day.ts`, unit tested): closed hours are shaded anyway and a break inside the rows stays visible.
- T13: RED observed ("renders a DST fall-back day without duplicate keys", Santiago 2026-04-04). Slot buttons are keyed by `at.toISOString()`. `hourMarks` keys by label are unique (a repeated hour is emitted once, asserted in `agenda-day.test.ts`), no change needed.
- T14: RED not possible (test-only task). Teeth shown by mutating `goTo` to always append `?fecha=`, which failed "'Hoy' from another day pushes the bare pathname, without ?fecha=" (restored).
- T15: RED observed (container test and create-dialog test). `CreateDialog` takes `onClearError`; the container resets both create mutations on tab switch.

### API commit (T1-T7), 72cb08e

- T1: RED observed (service tests: createBlock/createAppointment/cancel explicit shape). Explicit `toBookingView` shared with `day`; `cancel` returns `{ id, status }`. Web callers ignore the mutation results, no change needed.
- T2: RED observed (integration "markCancelled: status guard", with the repository fix stashed). UPDATE now guarded by `status in (confirmed, pending_deposit)`; service re-reads on null (cancelled = idempotent, completed/no_show = BAD_REQUEST). Service tests "re-reads when the guarded update loses a race" were RED first.
- T3: RED observed ("cancel: losing a race to another cancel returns the cancelled view"); completion race stays a refusal.
- T4: RED observed (integration "parallel creates for one phone never exceed the limit of 2", failed twice before the fix). `insertWithPhoneLimit`: advisory xact lock on hashtext(professionalId:phone) + count + insert in the booking insert transaction (new optional `guard` param). Docs updated (api CLAUDE.md, agenda-real.md).
- T5: RED not observed (assertions tightened on existing behaviour; the page mapping was extracted into `[slug]/profile-or-null.ts` and tested in `profile-or-null.test.ts`).
- T6: RED not possible (behaviour-preserving refactor to `nameField`/`moneyField`); teeth shown by mutating max 255 -> 254, which failed "keeps the shared NAME and MONEY boundaries".
- T7: no code change. Grepped repo (packages, apps, e2e, docs) for the old English strings ("endMinute must be greater than startMinute", "endsAt must be after startsAt", "to must be after from"): zero matches outside git history. Spanish messages stay by project rule.

### Follow-up from the review of the fixes

- F1 (web): `create-dialog` ignores a click on the active tab; `clearCreateError` leaves a pending mutation alone. RED observed: after the reset the submit label went back to "Bloquear horario" mid-request (second request possible).
- F2 (web): `trpc-error.wire.test.ts` runs the real `appRouter` and error formatter over `httpBatchStreamLink` and feeds the client error to `errorMessage`. Teeth: renaming `zodError` in the formatter turns it red.
- F3 (api): `PhoneLimitError` has a name and message (RED observed); `insertWithPhoneLimit` requires `clientPhone: string` (type-level, no `?? ""`); test for the NOT_FOUND re-read in `booking.cancel` (teeth: mutating the branch turns it red).
- Checks: format, lint, typecheck, test (db 103, api 166, nextjs 225, pr-guard 9), build, integration (db 30, api 56).
