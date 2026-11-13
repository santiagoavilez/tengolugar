# Client notes

`client_note` stores one free-text note (at most 1000 characters) for each
`(professional_id, client_key)`. It carries `account_id` and the composite
`(account_id, professional_id)` foreign key to `professional`, like the other
barber-owned tables. Both ids always come from the authenticated context.

The canonical key is the identity used by `booking.clients`: phone digits, or
`name:` followed by the lowercased, trimmed name when no phone digits exist.
Empty notes delete the row. `created_at` is preserved by updates; `updated_at`
tracks the last save. Demo transport aliases are never persisted as keys.

Generate the migration with `pnpm db:generate` before running integration tests
or deploying this schema. The test harness applies migrations, not schema push.
