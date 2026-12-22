# Operations runbook — Tengo Lugar

## Database backups (Supabase Free)

Supabase Free keeps no backups the project can restore, so a workflow takes its own (backlog BACKUP-001). Since 2026-12-14 it runs in the private repository `santiagoavilez/tengolugar-backups`, not here: artifacts of a public repository can be downloaded by anyone signed in to GitHub, and the dumps hold client names and phones (SEC-001). The restore script stays in this repository too.

|             |                                                                                                                                                                           |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| What        | `pg_dump` of the `public` (app tables) and `drizzle` (migration history) schemas. Supabase's own schemas (`auth`, `storage`, ...) are not used by the app: auth is Clerk. |
| When        | Daily at 06:00 UTC (03:00 Argentina), `.github/workflows/db-backup.yml` in `tengolugar-backups`; also by hand (Actions → DB backup → Run workflow there).                 |
| Check       | Every run restores the dump into a throwaway Postgres 17 with `scripts/db-backup/restore.sh` before keeping it. A dump that does not restore fails the run.               |
| Where       | Artifact `db-backup-YYYY-MM-DD` of `tengolugar-backups` (`db.dump.gpg`, AES-256, passphrase in the `BACKUP_PASSPHRASE` secret), kept 30 days.                             |
| RPO         | Up to 24 h of data (the last daily dump).                                                                                                                                 |
| Not covered | Photos (Cloudinary), env vars (Vercel), Clerk users.                                                                                                                      |

Setup (once, in `tengolugar-backups`): create the repository secret `BACKUP_PASSPHRASE` (a long random string) and store a copy outside GitHub, e.g. a password manager. **Without the passphrase the backups cannot be decrypted.** It also needs `SUPABASE_MIGRATIONS_URL`, the same Supabase session pooler string (port 5432) that `deploy.yml` uses here; secrets cannot be copied between repositories, so set it by hand.

A failed run (secret missing, dump or restore check failing) shows in Actions and GitHub emails the repository owner by default.

### Restore

Never restore over the live database. The script refuses a target whose `public` schema has tables.

1. Download the artifact from the run you want (Actions → DB backup → run → Artifacts) and unzip it.
2. Decrypt: `gpg --batch --pinentry-mode loopback --passphrase "<BACKUP_PASSPHRASE>" -d -o db.dump db.dump.gpg`
3. Get an empty Postgres 17:
   - Rehearsal: `pnpm db:test:up`, then `docker exec barber-scheduler-postgres-1 psql -U postgres -c "create database restore"`; target `postgres://postgres@host.docker.internal:5433/restore`.
   - Disaster: a new Supabase project in `sa-east-1` (the Free plan allows two active projects; this organization already has two, so pause one first). Use its session pooler string as target.
4. Restore (any machine with Docker; from the repository root):

   ```sh
   docker run --rm -e TARGET_URL="<target url>" -v "$PWD:/repo" postgres:17 \
     sh /repo/scripts/db-backup/restore.sh /repo/db.dump
   ```

   It creates `btree_gist` (needed by the booking overlap constraint), restores, and prints the migration, account and booking counts. Compare them with the source if it is still reachable.

5. Disaster only: point `POSTGRES_URL` (Vercel, transaction pooler) and the `SUPABASE_MIGRATIONS_URL` secret at the new project, redeploy, and check sign-in, a public booking page and the agenda.
6. Delete `db.dump` and `db.dump.gpg` from the machine: they hold client names and phones.

### Rehearsal log

| Date       | Source                                                                                                            | Result                                                                                                                                |
| ---------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-11-16 | Local Postgres 17 with all 22 migrations, RLS on every table and the `rls_auto_enable` function, as in production | Dump → encrypt → decrypt → restore OK: 22 migrations, data rows, `booking_no_overlap` and RLS restored; a non-empty target is refused |
| 2026-11-16 | Production, first workflow run (manual, 50 s)                                                                     | Dump 80 KB; restore check OK: 22 migrations, 3 accounts, 202 bookings, `booking_no_overlap` present                                   |
| 2026-12-14 | Production, first run in `tengolugar-backups` (manual)                                                            | Dump 129 KB; restore check OK: 40 migrations, 7 accounts, 345 bookings, `booking_no_overlap` present                                  |

Production facts the procedure depends on (checked 2026-11-16): Postgres 17, about 12 MB, `btree_gist` installed in `public`, RLS enabled on all 17 tables without policies (the app connects as the owner).

## Deploy

`main` deploys through `.github/workflows/deploy.yml`, never through Vercel's Git integration: apply migrations, trigger the Vercel deploy hook, then poll the Vercel API (`GET /v6/deployments`, production deployments created after the hook's job) every 10 s until the build is `READY` (green) or `ERROR`/`CANCELED` (red, with the deployment URL in the error). A failed build never replaces the live deployment: production keeps serving the previous one.

Setup (once): create the repository secret `VERCEL_TOKEN` (Vercel → Account Settings → Tokens, scoped to the team that owns `tengolugar`). The project and team ids are in the workflow; they are not secrets. Without the token the deploy step stops before triggering anything.

### When a deploy fails

1. Open the deployment URL from the failed step, read the build log, fix forward with a new PR.
2. Migrations already ran: they are forward-only (`pnpm db:generate`, never edited after merge), so the previous code must keep working on the new schema. Write migrations that way (add before use, drop only after the code stopped using it).

### Rolling back a bad deploy that went live

1. Vercel → Project → Deployments → the last good production deployment → **Promote** (instant, no rebuild).
2. Do not roll back the database: fix forward with a new migration if the schema itself is wrong.
3. The next push to `main` deploys again and replaces the promoted one, so merge the fix before anything else.

## Booking reminders cron

`/api/cron/booking-reminders` runs daily at 13:00 UTC (10:00 Argentina), authenticated with `CRON_SECRET`. Its route exports `maxDuration = 300` (five minutes) for reminder batches ([function limits](https://vercel.com/docs/functions/limitations), checked 2026-11-16). The Vercel team is on Pro since 2026-11-18: keep it there, since Hobby rejects the every-minute `/api/cron/deposit-holds` schedule at deploy time and allows only daily crons. Keep Fluid compute enabled.

A push deadline is an unconfirmed delivery: the request may still arrive. Like WhatsApp, it keeps the booking claim and device, so neither the cron's WhatsApp pass nor the barber's manual reminder list sends a duplicate. The adapter throws the shared `UnconfirmedSendError` ("Push delivery unconfirmed: ..."), which barber notices and the waitlist freed-slot push also treat as unconfirmed (device and claim kept). The service logs the unconfirmed send without counting it (the cron summary has no push "unconfirmed" counter yet); definite push refusals still release the claim and drop the device. Keeping a claim can suppress an undelivered reminder; this is the existing at-most-once tradeoff.

### Readiness indexes (DB-001)

- `schedule_exception(professional_id, starts_at)`: availability/schedule `listExceptions` filters by account and professional, `starts_at < to`, `ends_at > from`, then orders by start. The B-tree narrows the professional/start scan; account and end remain filters. Existing schedule exceptions have only the primary key and foreign keys, no matching index (foreign keys do not create one). This supports availability, not the reminder cron, which does not read exceptions.
- `booking(starts_at)`: both reminder scans filter `starts_at >= from AND starts_at < to` across accounts, without a fixed professional. The existing `(professional_id, starts_at)` B-tree has a different leading key. `booking_no_overlap` is a partial GiST on professional and `tstzrange(starts_at, ends_at, '[)')`, not a scalar `starts_at` index, so it does not duplicate this access path.

These are schema-only additions, not measured speedups. No production access or `EXPLAIN` was performed; at roughly 200 bookings a sequential scan may still be best. Parent: run `pnpm db:generate`, inspect the generated SQL/metadata, then verify tests and compare `EXPLAIN (ANALYZE, BUFFERS)` on representative local data before deployment. Do not use `db:push`.

## Security headers

Every route sends the headers from `apps/nextjs/src/lib/security-headers.ts`. HSTS, Permissions-Policy and the full Content-Security-Policy (Clerk, Cloudinary, Google Maps, Sentry) are **enforced** since 2026-12-22. Browsers block anything outside the policy and still report it to Sentry (CSP issues in the `tengo-lugar` project), so a missing origin shows up there.

Checked locally on 2026-11-16 (production build): the landing, `/demo` with the map and the signed-in agenda load without violations. Not exercised: a photo upload (`api.cloudinary.com`) and the Cloudflare sign-in challenge.

Reports reviewed on 2026-12-13 (90 days, 10 issues, [SEC-002](../audit/BACKLOG.md#sec-002)):

| Report                                                                    | Source                                                      | Disposition                                                                                            |
| ------------------------------------------------------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `script` from `wasm-eval:` (TENGO-LUGAR-5)                                | Google Maps label worker, every browser                     | allowed: `'wasm-unsafe-eval'` in `script-src` (narrower than the `'unsafe-eval'` Google's guide lists) |
| `connect` to `www.gstatic.com` (TENGO-LUGAR-7)                            | Google Maps styles                                          | allowed: `https://*.gstatic.com` in `connect-src`                                                      |
| `connect` to `data:` (TENGO-LUGAR-4)                                      | Google Maps label worker                                    | allowed: `data:` and `blob:` in `connect-src`                                                          |
| `connect` to `res.cloudinary.com` (TENGO-LUGAR-N, once)                   | an app chunk fetching a profile photo in an Android WebView | allowed: `https://res.cloudinary.com` in `connect-src`                                                 |
| `script` from `connect.facebook.net/pcm.js` (TENGO-LUGAR-H)               | injected by Instagram's in-app browser                      | kept blocked (not the app's code)                                                                      |
| `vercel.live` script and frame, a preview `manifest`                      | preview deployments only                                    | kept blocked in production                                                                             |
| `connect` to `tengolugar.com` (8, 2026-11-18 only), one `frame-ancestors` | a past deployment / a framing attempt                       | no change                                                                                              |

Reports reviewed on 2026-12-22 before enforcing (14 days, 105 reports, 4 issues): the three Maps issues (TENGO-LUGAR-5, -7, -4) stopped on 2026-12-12, once their allowances were live; only TENGO-LUGAR-H (Instagram's injected Facebook script, on public booking pages) kept coming and stays blocked.

`script-src` keeps `'unsafe-inline'` (Next's bootstrap scripts carry no nonce), so enforcing the policy blocks third-party origins and framing but not an inline script injection; nonces are separate work.

After the deploy that enforces it, and after any change to the policy:

1. Check sign-in, a public booking page with its map, a photo upload and the agenda. If something breaks, promote the previous deployment (see Deploy).
2. Read new CSP issues in Sentry. A report from the app's own code means a missing origin, and that feature is now broken: add the origin to the policy (and its test) and deploy. Reports from extensions or in-app browsers stay blocked.
