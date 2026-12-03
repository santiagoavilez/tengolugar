# SEC-001 — Redacted publication secret scan

**2026-12-03 · REVIEW; keep the repository private.** No credential was confirmed in the scanned Git publication history. The scan identified credential material in the ignored root `.env`; this is local configuration, not evidence of Git exposure. Git candidates, possible personal data, screenshots and retained CI artifacts still require owner review. No credential was validated against a provider.

## Coverage

| Surface | Local evidence |
| --- | --- |
| Snapshot | `fix/sec-003-telemetry-scrub` at `c1c3b3d58142`; clean Git status before the scan; not a shallow clone. No ref or source changed. |
| Refs and history | 33 local branches, 39 remote-tracking refs, 0 tags, 1 stash ref and 1 Codex ref as seen locally. `--all` reached 295 commits; 295 commit messages scanned. Patch stream covered 294 commits and 960 paths (256,950 added/deleted text lines); `eba20c2f64ee` had no first-parent patch. Side commits were traversed independently. Deleted-file text was scanned on removal as well as when added. |
| Working tree | 892 tracked paths and 10,307 untracked paths, including ignored files, after exclusions. Of these, 7,771 files entered the text pass (220,078 bounded lines) and 3,428 binary paths were inventoried. No non-ignored untracked paths existed before audit edits. Scanned 4 workflow, 2 Compose, 357 fixture/test/seed-like, 30 script, 57 docs and 15 public paths (overlapping categories). |
| Dotenv | `.env.example` is the only tracked dotenv path. Its additions were reported at `b3883ed4913d` and `c063cbcb1987` by the all-parent add inventory. The ignored `.env` was scanned separately. An in-memory exact-match comparison for 9 non-placeholder local strings/password components found no copies in the other scanned text. |
| Binary and generated artifacts | 15 Git binary paths (12 in the checkout); no archive or DB dump identified by tracked filename/type. The ignored tree contained 3,330 `.turbo` cache blobs, 72 E2E screenshots in `apps/nextjs/e2e/screenshots/`, 11 `.playwright-mcp` PNGs and three `.codegraph` DB-related files. Keep these out of publication; captures and the local DB/cache are not cleared. |
| Outside this scan | Binary bodies, OCR, image metadata, archive contents, lockfile bodies, `node_modules`, `dist`, `.next`, unreachable objects/reflogs, refs absent from this clone, remote CI run artifacts/logs and release assets. `.github/workflows/db-backup.yml` declares encrypted database backup artifacts; the workflow was scanned, not its retained outputs. No Git LFS pointer hit or current indexed submodule/symlink was detected. |

Three ignored files had records over the 256 Ki UTF-16 code-unit limit: `.claude/skills/impeccable/scripts/data/font-index.json`, `apps/nextjs/.cache/tsbuildinfo.json` and `packages/api/.cache/tsbuildinfo.json`. No history overlength/decode gap was reported. Line-oriented UTF-8 heuristics do not clear encoded, transformed, multiline or unrecognized formats.

### Current `.env.example` — names only

`ADMIN_USER_IDS`, `CLERK_SECRET_KEY`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_FOLDER`, `DEMO_CLERK_USER_ID`, `NEXT_PUBLIC_ACCESS_WHATSAPP`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID`, `NEXT_PUBLIC_SENTRY_DSN`, `POSTGRES_URL`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_BOOKING_CODE`, `WHATSAPP_PHONE_NUMBER_ID`.

## Method and exact Git options

Git `2.47.1.windows.2`, Node `v22.14.0`, PowerShell `5.1.19041.6456`. Neither Gitleaks nor TruffleHog was installed or used. PowerShell streamed Git stdout directly to a temporary in-memory Node program (`node -e "eval(process.env.SEC001_SCANNER)"`); no raw output, candidate digests, or scanner files were retained. Both PowerShell/native pipe encodings were UTF-8. Binaries were inventoried by path/type only (unknown types were checked for NUL in the first 8,000 bytes).

```powershell
$base = @('--no-pager','--no-replace-objects','-c','core.quotePath=false','-c','core.bigFileThreshold=8m')
$ex = @(':(exclude,glob)**/node_modules/**',':(exclude,glob)**/dist/**',':(exclude,glob)**/.next/**')
$locks = ('pnpm-lock.yaml package-lock.json npm-shrinkwrap.json yarn.lock bun.lock bun.lockb deno.lock composer.lock Cargo.lock Gemfile.lock Pipfile.lock poetry.lock' -split ' ') | ForEach-Object { ':(exclude,glob)**/' + $_ }
git @base rev-list --all --count
git @base for-each-ref '--format=%(refname)' refs/heads refs/remotes refs/tags
git @base ls-files --cached --deduplicate
git @base ls-files --others -- . @ex
git @base log --all --full-history --diff-merges=first-parent --no-notes --no-renames --no-ext-diff --no-textconv --no-color --no-prefix --no-decorate '--format=%x1e%h' --abbrev=12 -p -U0 -- . @ex @locks
git @base log --all --no-notes '--format=%x1e%h%n%B' --abbrev=12
git status --short --branch
git rev-parse --short=12 HEAD
git rev-parse --is-shallow-repository
git for-each-ref '--format=%(refname)'
git ls-files --others --exclude-standard
git ls-files --stage
git ls-files -- '.env*' ':(glob)**/.env*'
git log --all --diff-filter=A --format='%h' --name-only -- '*.env*'
git log --all --full-history -m --no-renames --diff-filter=A --format='%h' --abbrev=12 --name-only -- '*.env*'
git check-ignore -- .env .playwright-mcp/ .turbo/ .codegraph/ .cache/
git log --all --format='%h' -G '^version https://git-lfs.github.com/spec/v1$' -- . @ex
git show --format= --name-only --no-renames --diff-merges=first-parent eba20c2f64ee
```

Additional triage used `git show <commit>:<path>` piped directly to a Node redactor for `.env.example` (`b3883ed4913d`, `d7b1d62b297c`), `ci.yml` (`d7b1d62b297c`), `security-headers.test.ts` (`45050da30f41`), `playwright.config.ts` (`8122907b8bb2`), `env.test.ts` (`598eedc3c89a`), `e2e/test-config.ts` (`052fdf121340`, `8122907b8bb2`) and `guard.test.ts` (`d7b1d62b297c`). It emitted only shape/placeholder flags. The current dotenv example name inventory extracted only assignment names, including commented assignments.

The scan combined provider-format regexes, named literal assignments, and credential-bearing connection URLs. The generic entropy rule used ≥24 token-like characters, mixed uppercase/digit input and Shannon entropy ≥4.05 bits/character, excluding common hash/ID field names. JWT payload role checks were local and did not authenticate tokens. Phone heuristics used 9–15 digit strings in phone contexts or fixture-like paths, and email checks were lexical. Files over 8 MiB and lines over 256 Ki code units were outside body limits. Deduplication was by rule, path and value in memory only; a row found in the tree and history is counted under history. Counts are candidate records, not distinct people, credential identities or incidents.

## Redacted counts by rule

| Rule | Git history (may also be in checkout) | Ignored `.env` only | Other worktree only | Total |
| --- | ---: | ---: | ---: | ---: |
| Clerk live secret | 0 | 0 | 0 | 0 |
| Clerk live publishable | 1 | 0 | 0 | 1 |
| Clerk test key | 4 | 2 | 0 | 6 |
| Supabase secret | 0 | 0 | 0 | 0 |
| Supabase service_role key | 0 | 0 | 0 | 0 |
| JWT / Supabase service-role JWT | 0 | 0 | 0 | 0 |
| Cloudinary API secret | 4 | 1 | 0 | 5 |
| Cloudinary DSN | 0 | 1 | 0 | 1 |
| Mercado Pago token | 0 | 0 | 0 | 0 |
| Meta access token | 2 | 1 | 0 | 3 |
| VAPID private key | 1 | 0 | 0 | 1 |
| Sentry auth token | 0 | 1 | 0 | 1 |
| Sentry DSN | 1 | 1 | 0 | 2 |
| Google Maps key | 2 | 1 | 0 | 3 |
| CRON_SECRET | 2 | 1 | 0 | 3 |
| Passworded database URL | 16 | 2 | 0 | 18 |
| Private key PEM | 0 | 0 | 0 | 0 |
| Named credential | 18 | 1 | 0 | 19 |
| High-entropy assignment | 1 | 1 | 0 | 2 |
| Other provider key | 0 | 0 | 0 | 0 |
| Email-like | 24 | 2 | 47 | 73 |
| Phone-like | 107 | 0 | 688 | 795 |

Total: **933** candidate records: **183** associated with Git history, **15** in the ignored dotenv only, **735** elsewhere in the worktree only. The PII patterns alone generated 868 records, including 659 low-signal formatter-cache number matches. No provider credential was confirmed in Git; a 44-character historical Playwright assignment remains unresolved.

## Owner actions before publication

1. Keep the checkout private. Exclude `.env`, the ignored browser captures, local caches and DBs. Investigate `apps/nextjs/playwright.config.ts` at `8122907b8bb2:83` in a private session: confirm its provenance and whether any environment ever accepted it. Do not treat a test filename as proof a credential is safe.
2. Review possible real contact data in the appendix, especially `packages/api/src/modules/demo/demo-seed.ts`, fixtures with plausible values, documentation, commit messages and captured browser output. Replace real data with reserved or synthetic values in the authorized release scope. Review screenshots visually and verify artifact retention/access, backups, logs and release attachments separately.
3. Rotate only when exposure is confirmed or cannot be ruled out. For the ignored local configuration, check exposure first; no matching Git record was found. If exposed: restrict access; issue replacements for the affected DB user, Clerk test signing secret, Cloudinary API secret, Meta token, Sentry auth token or cron bearer secret; update authorized consumers through the secret store; verify them in an authorized environment; and revoke the old credentials. Revoke immediately if abuse is suspected and the owner can safely handle the outage. Review Google Maps key restrictions separately. Treat a Sentry DSN or Clerk publishable key as an identifier, not as a private signing secret.
4. Rerun the scan against the exact proposed refs and any owner-approved release artifact set. History cleanup, if approved separately, does not replace revocation. Record the owner's dispositions before changing repository visibility.

## Credential and identifier evidence

Each line is redacted in full; grouped rows share a path, representative commit, rule and disposition. A worktree-only row has no matching scanned historical record. Historical line numbers refer to the reported patch side (additions preferred).

| Path | Commit / scope | Line(s) | Rule × candidates | Mask | Disposition |
| --- | --- | --- | --- | --- | --- |
| `apps/nextjs/src/lib/__tests__/security-headers.test.ts` | `45050da30f41` | 27 | Clerk live publishable ×1 | [redacted] | test fixture |
| `.env` | Worktree only | 12 | Clerk test key ×1 | [redacted] | false positive (non-secret identifier) |
| `.env` | Worktree only | 13 | Clerk test key ×1 | [redacted] | confirmed credential (configured locally) |
| `.env.example` | `b3883ed4913d` | 8 | Clerk test key ×1 | [redacted] | test fixture / example placeholder |
| `.github/workflows/ci.yml` | `d7b1d62b297c` | 91, 92 | Clerk test key ×2 | [redacted] | test fixture / example placeholder |
| `apps/nextjs/src/lib/__tests__/security-headers.test.ts` | `45050da30f41` | 10 | Clerk test key ×1 | [redacted] | test fixture |
| `.env` | Worktree only | 38 | Cloudinary API secret ×1 | [redacted] | confirmed credential (configured locally) |
| `.env.example` | `d7b1d62b297c` | 20 | Cloudinary API secret ×1 | [redacted] | test fixture / example placeholder |
| `.github/workflows/ci.yml` | `d7b1d62b297c` | 95 | Cloudinary API secret ×1 | [redacted] | test fixture / example placeholder |
| `apps/nextjs/playwright.config.ts` | `8122907b8bb2` | 73 | Cloudinary API secret ×1 | [redacted] | test fixture |
| `apps/nextjs/src/__tests__/env.test.ts` | `598eedc3c89a` | 20 | Cloudinary API secret ×1 | [redacted] | test fixture |
| `.env` | Worktree only | 42 | Cloudinary DSN ×1 | [redacted] | confirmed credential (configured locally) |
| `.env` | Worktree only | 55 | CRON_SECRET ×1 | [redacted] | confirmed credential (configured locally) |
| `apps/nextjs/src/__tests__/env.test.ts` | `598eedc3c89a` | 17 | CRON_SECRET ×1 | [redacted] | test fixture |
| `apps/nextjs/src/app/api/cron/booking-reminders/__tests__/route.test.ts` | `45050da30f41` | 18 | CRON_SECRET ×1 | [redacted] | test fixture / synthetic value |
| `.env` | Worktree only | 48 | Google Maps key ×1 | [redacted] | needs owner decision |
| `.env.example` | `2307c730246a` | 33 | Google Maps key ×1 | [redacted] | test fixture / example placeholder |
| `docs/google-maps-setup.md` | `2307c730246a` | 57 | Google Maps key ×1 | [redacted] | false positive (placeholder or non-secret) |
| `.env` | Worktree only | 58 | High-entropy assignment ×1 | [redacted] | needs owner decision |
| `apps/nextjs/playwright.config.ts` | `8122907b8bb2` | 83 | High-entropy assignment ×1 | [redacted] | false positive (owner: fake test key; only on unpushed branch `feat/deposit-mercado-pago`; replace with a valid 32-byte base64 placeholder when that branch resumes) |
| `.env` | Worktree only | 66 | Meta access token ×1 | [redacted] | confirmed credential (configured locally) |
| `.env.example` | `5acecb3a1408` | 37 | Meta access token ×1 | [redacted] | test fixture / example placeholder |
| `apps/nextjs/src/__tests__/env.test.ts` | `598eedc3c89a` | 68 | Meta access token ×1 | [redacted] | test fixture |
| `.env` | Worktree only | 37 | Named credential ×1 | [redacted] | false positive (non-secret identifier) |
| `.env.example` | `b3883ed4913d` | 9 | Named credential ×1 | [redacted] | test fixture / example placeholder |
| `.env.example` | `d7b1d62b297c` | 19 | Named credential ×1 | [redacted] | test fixture / example placeholder |
| `.github/workflows/ci.yml` | `d7b1d62b297c` | 94 | Named credential ×1 | [redacted] | test fixture / example placeholder |
| `apps/nextjs/e2e/test-config.ts` | `052fdf121340` | 16 | Named credential ×1 | [redacted] | test fixture |
| `apps/nextjs/e2e/test-config.ts` | `8122907b8bb2` | 18 | Named credential ×1 | [redacted] | test fixture |
| `apps/nextjs/playwright.config.ts` | `8122907b8bb2` | 72, 82 | Named credential ×2 | [redacted] | test fixture |
| `apps/nextjs/src/__tests__/env.test.ts` | `598eedc3c89a` | 9 | Named credential ×1 | [redacted] | test fixture |
| `apps/nextjs/src/__tests__/env.test.ts` | `8122907b8bb2` | 52, 54 | Named credential ×2 | [redacted] | test fixture |
| `apps/nextjs/src/app/api/mercado-pago/webhook/route.test.ts` | `8122907b8bb2` | 11 | Named credential ×1 | [redacted] | test fixture / synthetic value |
| `apps/nextjs/src/app/api/mercado-pago/webhook/verify-signature.test.ts` | `8122907b8bb2` | 7, 38 | Named credential ×2 | [redacted] | test fixture / synthetic value |
| `apps/nextjs/src/lib/uploads/__tests__/cloudinary-upload.test.ts` | `3eaa540b35ad` | 54 | Named credential ×1 | [redacted] | test fixture / synthetic value |
| `packages/api/src/lib/__tests__/cloudinary-deposit-proofs.test.ts` | `c976d5ddab79` | 7 | Named credential ×1 | [redacted] | false positive (placeholder or non-secret) |
| `packages/api/src/lib/__tests__/mercado-pago-api.test.ts` | `8b048c6d8bd8` | 11 | Named credential ×1 | [redacted] | test fixture / synthetic value |
| `packages/api/src/lib/__tests__/photo-upload.test.ts` | `85e6047116b6` | 76, 99 | Named credential ×2 | [redacted] | test fixture / synthetic value |
| `.env` | Worktree only | 5 | Passworded database URL ×1 | [redacted] | confirmed credential (configured locally) |
| `.env` | Worktree only | 8 | Passworded database URL ×1 | [redacted] | test fixture (local-only connection) |
| `.env.example` | `0853f0a4d11d` | 5 | Passworded database URL ×1 | [redacted] | test fixture / example placeholder |
| `.env.example` | `d7b1d62b297c` | 5 | Passworded database URL ×1 | [redacted] | test fixture / example placeholder |
| `.github/workflows/ci.yml` | `d7b1d62b297c` | 84, 90 | Passworded database URL ×2 | [redacted] | test fixture / example placeholder |
| `apps/nextjs/src/__tests__/env.test.ts` | `598eedc3c89a` | 8 | Passworded database URL ×1 | [redacted] | test fixture |
| `odd/tasks/barber-phone-verification.md` | `4fd69e9be27d` | 58 | Passworded database URL ×1 | [redacted] | test fixture / synthetic value |
| `odd/tasks/deposit-lifecycle.md` | `c976d5ddab79` | 20 | Passworded database URL ×1 | [redacted] | test fixture / synthetic value |
| `packages/db/CLAUDE.md` | `d7b1d62b297c` | 53 | Passworded database URL ×1 | [redacted] | test fixture / synthetic value |
| `packages/db/src/__tests__/integration/migrate.integration.test.ts` | `dfcfca69dd34` | 11 | Passworded database URL ×1 | [redacted] | test fixture / synthetic value |
| `packages/db/src/testing/guard.test.ts` | `d7b1d62b297c` | 7, 8, 9, 15, 16, 17 | Passworded database URL ×6 | [redacted] | test fixture |
| `packages/db/src/testing/harness.ts` | `d7b1d62b297c` | 12 | Passworded database URL ×1 | [redacted] | test fixture / synthetic value |
| `.env` | Worktree only | 23 | Sentry auth token ×1 | [redacted] | confirmed credential (configured locally) |
| `.env` | Worktree only | 20 | Sentry DSN ×1 | [redacted] | false positive (non-secret identifier) |
| `apps/nextjs/src/lib/__tests__/security-headers.test.ts` | `45050da30f41` | 11 | Sentry DSN ×1 | [redacted] | test fixture |
| `packages/api/src/lib/__tests__/vapid-config.test.ts` | `0c50d577f351` | 7 | VAPID private key ×1 | [redacted] | test fixture / synthetic value |

## PII-like evidence

These are format matches, not verified people. Formatter cache numeric metadata is grouped below instead of treating it as customer data; exclude these ignored files from the release.

| Path | Scope | Rule × candidates | Mask | Disposition |
| --- | --- | --- | --- | --- |
| `apps/nextjs/.cache/.prettiercache` | Worktree only | Phone-like ×385 | [redacted] | false positive (formatter cache numeric metadata) |
| `packages/api/.cache/.prettiercache` | Worktree only | Phone-like ×165 | [redacted] | false positive (formatter cache numeric metadata) |
| `packages/db/.cache/.prettiercache` | Worktree only | Phone-like ×109 | [redacted] | false positive (formatter cache numeric metadata) |

| Path | Commit / scope | Line(s) | Rule × candidates | Mask | Disposition |
| --- | --- | --- | --- | --- | --- |
| `.cache/demo-smoke.cjs` | Worktree only | 16693, 23593 | Email-like ×2 | [redacted] | needs owner decision |
| `.cache/landing-runtime.cjs` | Worktree only | 12573, 14213 | Email-like ×2 | [redacted] | needs owner decision |
| `.env` | Worktree only | 5, 20 | Email-like ×2 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-13T15-47-30-233Z.yml` | Worktree only | 158 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-16T16-55-20-108Z.yml` | Worktree only | 77 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-16T16-55-44-940Z.yml` | Worktree only | 161 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-16T16-55-50-982Z.yml` | Worktree only | 162 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-17T09-40-09-295Z.yml` | Worktree only | 69 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-17T09-40-19-743Z.yml` | Worktree only | 69 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-17T09-40-22-074Z.yml` | Worktree only | 69 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-17T09-40-27-148Z.yml` | Worktree only | 69 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-17T09-40-36-344Z.yml` | Worktree only | 69 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-18T09-47-59-455Z.yml` | Worktree only | 77 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-18T09-48-03-663Z.yml` | Worktree only | 77 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-18T09-48-13-732Z.yml` | Worktree only | 85 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-18T09-48-17-933Z.yml` | Worktree only | 85 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-18T09-48-22-164Z.yml` | Worktree only | 85 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-18T09-48-56-362Z.yml` | Worktree only | 69 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-18T09-49-00-759Z.yml` | Worktree only | 69 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-18T09-49-01-756Z.yml` | Worktree only | 69 | Email-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-18T09-49-08-832Z.yml` | Worktree only | 69 | Email-like ×1 | [redacted] | needs owner decision |
| `[commit message]` | `8b05af64962d` | 63, 79, 104, 256 | Email-like ×4 | [redacted] | needs owner decision |
| `[commit message]` | `2f81afb99cda` | 49, 82 | Email-like ×2 | [redacted] | needs owner decision |
| `[commit message]` | `576220b00724` | 6 | Email-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/.turbo/turbo-build.log` | Worktree only | 6 | Email-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/.turbo/turbo-format.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/.turbo/turbo-lint.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/.turbo/turbo-typecheck.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/e2e/README.md` | `890d57ec7345` | 25 | Email-like ×1 | [redacted] | test fixture / synthetic value |
| `apps/nextjs/e2e/test-config.ts` | `890d57ec7345` | 21 | Email-like ×1 | [redacted] | test fixture / synthetic value |
| `apps/nextjs/src/app/admin/__tests__/accounts-table.test.tsx` | `a0792a3faa6b` | 21 | Email-like ×1 | [redacted] | test fixture / synthetic value |
| `apps/nextjs/src/lib/__tests__/security-headers.test.ts` | `45050da30f41` | 11 | Email-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/lib/site.ts` | `b139164f3e58` | 9 | Email-like ×1 | [redacted] | needs owner decision |
| `docs/production/OPERATIONS_RUNBOOK.md` | `ea4c0b580535` | 27 | Email-like ×1 | [redacted] | needs owner decision |
| `package.json` | `b3883ed4913d` | 9 | Email-like ×1 | [redacted] | needs owner decision |
| `packages/api/.turbo/turbo-build.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `packages/api/.turbo/turbo-format.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `packages/api/.turbo/turbo-lint.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `packages/api/.turbo/turbo-typecheck.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/lib/__tests__/vapid-config.test.ts` | `0c50d577f351` | 8 | Email-like ×1 | [redacted] | test fixture / synthetic value |
| `packages/api/src/lib/__tests__/web-push-sender.test.ts` | `0c50d577f351` | 11 | Email-like ×1 | [redacted] | test fixture / synthetic value |
| `packages/api/src/modules/admin/__tests__/admin.service.test.ts` | `a0792a3faa6b` | 51 | Email-like ×1 | [redacted] | test fixture / synthetic value |
| `packages/api/src/modules/deposit/__tests__/deposit-channels.integration.test.ts` | `c976d5ddab79` | 59 | Email-like ×1 | [redacted] | test fixture / synthetic value |
| `packages/db/.turbo/turbo-build.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `packages/db/.turbo/turbo-format.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `packages/db/.turbo/turbo-lint.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `packages/db/.turbo/turbo-typecheck.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `packages/db/src/testing/guard.test.ts` | `d7b1d62b297c` | 8, 15, 16, 17 | Email-like ×4 | [redacted] | needs owner decision |
| `packages/ui/.turbo/turbo-format.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `packages/ui/.turbo/turbo-lint.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `packages/ui/.turbo/turbo-typecheck.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `README.md` | `0c50d577f351` | 67 | Email-like ×1 | [redacted] | test fixture / synthetic value |
| `README.md` | `14f623301db4` | 177 | Email-like ×1 | [redacted] | needs owner decision |
| `scripts/pr-guard/.turbo/turbo-format.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `scripts/pr-guard/.turbo/turbo-lint.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `scripts/pr-guard/.turbo/turbo-typecheck.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `tooling/eslint/.turbo/turbo-format.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `tooling/eslint/.turbo/turbo-typecheck.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `tooling/prettier/.turbo/turbo-format.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `tooling/prettier/.turbo/turbo-typecheck.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `tooling/tailwind/.turbo/turbo-format.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `tooling/tailwind/.turbo/turbo-lint.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `tooling/tailwind/.turbo/turbo-typecheck.log` | Worktree only | 2 | Email-like ×1 | [redacted] | needs owner decision |
| `.cache/demo-smoke.cjs` | Worktree only | 10250 | Phone-like ×1 | [redacted] | test fixture / synthetic value |
| `.cache/demo-smoke.cjs` | Worktree only | 23595 | Phone-like ×1 | [redacted] | needs owner decision |
| `.cache/landing-runtime.cjs` | Worktree only | 9895 | Phone-like ×1 | [redacted] | test fixture / synthetic value |
| `.cache/landing-runtime.cjs` | Worktree only | 14215 | Phone-like ×1 | [redacted] | needs owner decision |
| `.impeccable/hook.cache.json` | Worktree only | 1 | Phone-like ×6 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-13T20-13-55-828Z.yml` | Worktree only | 90 | Phone-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-13T20-13-55-861Z.yml` | Worktree only | 90 | Phone-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-13T20-14-08-489Z.yml` | Worktree only | 90 | Phone-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-13T20-14-31-286Z.yml` | Worktree only | 70, 77, 84, 91, 98, 115, 122, 139, 146, 153, 160, 167 | Phone-like ×12 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-13T20-14-38-130Z.yml` | Worktree only | 187 | Phone-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-13T20-14-38-163Z.yml` | Worktree only | 187 | Phone-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-17T09-40-36-344Z.yml` | Worktree only | 132 | Phone-like ×1 | [redacted] | needs owner decision |
| `.playwright-mcp/page-2026-11-18T09-49-08-832Z.yml` | Worktree only | 132 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/e2e/agenda-day.spec.ts` | `537a3c0150af` | 109 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/e2e/deposit-mercado-pago.spec.ts` | `8122907b8bb2` | 77 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/e2e/deposit.spec.ts` | `c976d5ddab79` | 72, 110 | Phone-like ×2 | [redacted] | needs owner decision |
| `apps/nextjs/e2e/notifications.spec.ts` | `caeaa1958b3c` | 47, 73 | Phone-like ×2 | [redacted] | needs owner decision |
| `apps/nextjs/e2e/onboarding.spec.ts` | `0853f0a4d11d` | 100 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/e2e/pre-signup-draft.spec.ts` | `967a330ba233` | 51 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/e2e/profile-edit.spec.ts` | `85e6047116b6` | 52, 68, 79, 93 | Phone-like ×4 | [redacted] | needs owner decision |
| `apps/nextjs/e2e/public-booking.spec.ts` | `7561833d20f4` | 87, 129, 229 | Phone-like ×3 | [redacted] | needs owner decision |
| `apps/nextjs/e2e/reminders.spec.ts` | `e4cd9e801f5e` | 76, 79 | Phone-like ×2 | [redacted] | needs owner decision |
| `apps/nextjs/e2e/waitlist.spec.ts` | `8e578af55382` | 60 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/scripts/capture-landing-shots.mjs` | `14f623301db4` | 16, 17, 18 | Phone-like ×3 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/[slug]/__tests__/booking-flow.test.tsx` | `7561833d20f4` | 46 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/[slug]/__tests__/booking-flow.test.tsx` | `5acecb3a1408` | 114 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/[slug]/__tests__/booking-flow.test.tsx` | `c976d5ddab79` | 165 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/[slug]/__tests__/public-page-sections.test.tsx` | `3eaa540b35ad` | 80 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/[slug]/__tests__/waitlist-join.test.tsx` | `823d98145d6a` | 203 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/admin/__tests__/accounts-table.test.tsx` | `a0792a3faa6b` | 12 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/agenda/__tests__/access-banner.test.tsx` | `a0792a3faa6b` | 20 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/agenda/__tests__/agenda-container.test.tsx` | `d7b1d62b297c` | 112 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/agenda/__tests__/client-list.test.tsx` | `e4cd9e801f5e` | 16 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/agenda/__tests__/client-record.test.tsx` | `cebe76894564` | 74, 258 | Phone-like ×2 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/agenda/__tests__/clients-container.test.tsx` | `e4cd9e801f5e` | 60 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/agenda/__tests__/locality-fields.test.tsx` | `e87bb7f8abab` | 11 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/agenda/__tests__/onboarding-form.test.tsx` | `d7b1d62b297c` | 67, 196, 253 | Phone-like ×3 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/agenda/__tests__/profile-container.test.tsx` | `85e6047116b6` | 117, 167 | Phone-like ×2 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/agenda/__tests__/profile-phone-gate.test.tsx` | `4fd69e9be27d` | 13, 34 | Phone-like ×2 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/agenda/__tests__/profile-summary.test.tsx` | `d7b1d62b297c` | 10, 30 | Phone-like ×2 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/agenda/__tests__/reminder-list.test.tsx` | `760e60326c62` | 15 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/agenda/__tests__/signup-phone.test.tsx` | `4fd69e9be27d` | 19 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/app/reserva/[token]/__tests__/reservation-container.test.tsx` | `7561833d20f4` | 41 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/lib/__tests__/agenda-day.test.ts` | `537a3c0150af` | 211 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/lib/__tests__/agenda-day.test.ts` | `37b3a733abdf` | 252 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/lib/__tests__/agenda-day.test.ts` | `9ccaa821b748` | 249 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/lib/__tests__/agenda-day.test.ts` | `fc145c91b52b` | 42, 57 | Phone-like ×2 | [redacted] | needs owner decision |
| `apps/nextjs/src/lib/__tests__/public-booking-links.test.ts` | `c976d5ddab79` | 30 | Phone-like ×2 | [redacted] | needs owner decision |
| `apps/nextjs/src/lib/__tests__/sentry-scrub.test.ts` | `498218af05e7` | 76 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/lib/phone-proofs.test.ts` | `5acecb3a1408` | 16 | Phone-like ×1 | [redacted] | needs owner decision |
| `apps/nextjs/src/lib/site.ts` | `22963b269086` | 11 | Phone-like ×1 | [redacted] | needs owner decision |
| `odd/tasks/client-record.md` | `cebe76894564` | 7 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/lib/__tests__/whatsapp-cancellation-sender.test.ts` | `fc145c91b52b` | 6 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/lib/__tests__/whatsapp-message-log.test.ts` | `fc145c91b52b` | 7, 23 | Phone-like ×2 | [redacted] | needs owner decision |
| `packages/api/src/lib/__tests__/whatsapp-reminder-sender.test.ts` | `7d6211871909` | 15 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/account/__tests__/account.repository.integration.test.ts` | `d7b1d62b297c` | 22 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/account/__tests__/account.repository.integration.test.ts` | `85e6047116b6` | 123 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/account/__tests__/account.router.test.ts` | `4fd69e9be27d` | 37 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/account/__tests__/account.router.test.ts` | `c976d5ddab79` | 157, 169 | Phone-like ×2 | [redacted] | needs owner decision |
| `packages/api/src/modules/account/__tests__/account.service.test.ts` | `85e6047116b6` | 189 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/account/__tests__/signup-phone.integration.test.ts` | `4fd69e9be27d` | 30, 127 | Phone-like ×2 | [redacted] | needs owner decision |
| `packages/api/src/modules/account/__tests__/signup-phone.service.test.ts` | `4fd69e9be27d` | 8, 114 | Phone-like ×2 | [redacted] | needs owner decision |
| `packages/api/src/modules/admin/__tests__/admin.service.test.ts` | `a0792a3faa6b` | 15 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/booking-reminder/__tests__/booking-reminder.whatsapp.test.ts` | `3565135780f7` | 76 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/booking-reminder/__tests__/booking-reminder.whatsapp.test.ts` | `fc145c91b52b` | 164 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/booking-reminder/__tests__/booking-reminder.whatsapp.test.ts` | `7d6211871909` | 213 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/booking/__tests__/booking.repository.integration.test.ts` | `760e60326c62` | 584 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/booking/__tests__/booking.repository.integration.test.ts` | `e4cd9e801f5e` | 843, 873 | Phone-like ×2 | [redacted] | needs owner decision |
| `packages/api/src/modules/booking/__tests__/booking.service.test.ts` | `cebe76894564` | 1026 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/booking/__tests__/booking.service.test.ts` | `9ccaa821b748` | 942, 953 | Phone-like ×2 | [redacted] | needs owner decision |
| `packages/api/src/modules/booking/__tests__/client-history.integration.test.ts` | `cebe76894564` | 53 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/booking/__tests__/client-record-source.test.ts` | `cebe76894564` | 31, 83 | Phone-like ×2 | [redacted] | needs owner decision |
| `packages/api/src/modules/clients/__tests__/clients.service.test.ts` | `cebe76894564` | 20 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/demo/__tests__/demo-seed.test.ts` | `9ccaa821b748` | 83 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/demo/__tests__/demo.repository.integration.test.ts` | `5acecb3a1408` | 56 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/demo/demo-seed.ts` | `9ccaa821b748` | 48 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/deposit/__tests__/deposit-channels.integration.test.ts` | `c976d5ddab79` | 88 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/phone-verification/__tests__/phone-verification.repository.integration.test.ts` | `5acecb3a1408` | 34 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/phone-verification/__tests__/phone-verification.service.test.ts` | `5acecb3a1408` | 7 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/public-booking/__tests__/deposit.service.test.ts` | `c976d5ddab79` | 19 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/public-booking/__tests__/public-booking.repository.integration.test.ts` | `14cf5f227df9` | 186 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/api/src/modules/public-booking/__tests__/public-booking.service.test.ts` | `7561833d20f4` | 18 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/db/src/__tests__/locality.test.ts` | `e87bb7f8abab` | 7 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/db/src/__tests__/onboarding-rules.test.ts` | `d7b1d62b297c` | 73, 74, 78, 90 | Phone-like ×4 | [redacted] | needs owner decision |
| `packages/db/src/__tests__/schemas.test.ts` | `d7b1d62b297c` | 268, 278, 313 | Phone-like ×3 | [redacted] | needs owner decision |
| `packages/db/src/__tests__/schemas.test.ts` | `7561833d20f4` | 576 | Phone-like ×1 | [redacted] | needs owner decision |
| `packages/db/src/__tests__/signup-phone.test.ts` | `4fd69e9be27d` | 14, 17, 23, 33 | Phone-like ×4 | [redacted] | needs owner decision |

## Git binary inventory (path and type only)

| Path (extension indicates type) | Representative commit | Disposition |
| --- | --- | --- |
| `apps/nextjs/assets/fonts/plus-jakarta-sans-500.woff` | `02c0494ec975` | Present |
| `apps/nextjs/assets/fonts/plus-jakarta-sans-800.woff` | `02c0494ec975` | Present |
| `apps/nextjs/e2e/fixtures/barber.png` | `0853f0a4d11d` | Present — owner visual/privacy review |
| `apps/nextjs/public/apple-touch-icon.png` | `97bdcbd529a4` | Present |
| `apps/nextjs/public/favicon.ico` | `97bdcbd529a4` | Present |
| `apps/nextjs/public/icons/icon-192.png` | `97bdcbd529a4` | Present |
| `apps/nextjs/public/icons/icon-512.png` | `97bdcbd529a4` | Present |
| `apps/nextjs/public/icons/icon-maskable-512.png` | `97bdcbd529a4` | Present |
| `apps/nextjs/public/landing/agenda.png` | `14f623301db4` | Present — owner visual/privacy review |
| `apps/nextjs/public/landing/booking.png` | `14f623301db4` | Present — owner visual/privacy review |
| `apps/nextjs/public/landing/notifications.png` | `14f623301db4` | Present — owner visual/privacy review |
| `apps/nextjs/public/landing/page.png` | `14f623301db4` | Present — owner visual/privacy review |
| `apps/nextjs/public/icons/icon-192x192.png` | `97bdcbd529a4` | History only |
| `apps/nextjs/public/icons/icon-512x512-maskable.png` | `97bdcbd529a4` | History only |
| `apps/nextjs/public/icons/icon-512x512.png` | `97bdcbd529a4` | History only |
