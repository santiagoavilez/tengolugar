# Release security gates (SEC-002, TEN-001, BOOK-001)

Objective: clear the three P0 security gates of the [open-source readiness checklist](../../docs/audit/OPEN_SOURCE_READINESS.md) before the source goes public. **Closed 2026-12-22:** all tasks done; the repository is public.
Branch: `chore/release-security-gates`. Delivery: ask-on-risk. Runner: Vitest (`pnpm test`, `pnpm test:integration` with `pnpm db:test:up`).

## Specs

- **S1 (SEC-002, dependencies):** Next.js moves from `15.5.28` to the vendor minimum fix `15.5.29` (three moderate advisories). Recheck the resolved PostCSS version afterwards and record its disposition. Zod and the ESLint tooling chain (`cross-spawn`, `minimatch`) are dispositioned separately, not forced into this patch.
- **S2 (SEC-002, controls):** Record an explicit disposition for each remaining release gap: report-only CSP, middleware exceptions, auth/origin/upload/redirect/cron boundaries.
- **S3 (TEN-001, inventory):** Extend the [tenant isolation inventory](../../docs/audit/TENANT_ISOLATION.md) to procedures added after 2026-12-03 (copilot, usage caps, copilot traces, proposal outcomes).
- **S4 (TEN-001, matrix):** "Two synthetic tenants prove rejection for reads/writes/IDs, proof downloads, role and removal scenarios where implemented" on real Postgres.
- **S5 (BOOK-001):** "Real Postgres proves one winner, adjacent slots, transaction-guarded reschedule/exception/expiry transitions, repeat requests and tenant/timezone cases", including bookings created through paths added after 2026-12-03 (copilot walk-ins). "No schema rewrite without a demonstrated failure."

## Tasks

| ID  | Specs  | Route  | Status                             | Commit      |
| --- | ------ | ------ | ---------------------------------- | ----------- |
| T1  | S1     | inline | done (gate green, review approved) | 061a3e7     |
| T2  | S3, S4 | inline | done (owner sign-off 2026-12-14)   | see L4      |
| T3  | S5     | inline | done (owner sign-off 2026-12-14)   | see L5      |
| T4  | S2     | inline | done; CSP enforced                 | see L8, L10 |

## Log

- **L1 (2026-12-13, user):** "1. Seguridad con prod en vivo (lo más importante). Con el código abierto, cualquiera puede leer cómo funciona una app que ya guarda teléfonos y turnos de clientes reales. Siguen abiertos: SEC-002 (huecos de seguridad de la app), postergado. TEN-001, en revisión: falta la prueba que confirma que un negocio no puede ver los datos de otro. BOOK-001, en revisión: falta confirmar que dos reservas simultáneas no pisan el mismo turno. ok arranquemos con esto"
- **L2:** Order: T1 first (concrete, already triaged in `docs/audit/sessions/2026-12-03-02.md`), then the tenant matrix, then concurrency, then the control dispositions.
- **L3 (T1):** `next` `^15.3.9` -> `^15.5.29`, resolved `15.5.29`; lockfile diff limited to Next.js packages. PostCSS `8.4.31` is an exact pin of `next@15.5.29` (all paths go through `next`); proposed disposition: accept until Next.js lifts it (owner sign-off pending). Gate with `TURBO_FORCE=true`: lint, typecheck, test (db 12, api 72 + 1 skipped, nextjs 137, pr-guard 1 files), build passed. `pnpm format` fails locally only on `apps/nextjs/.impeccable/hook.cache.json`, a file excluded through `.git/info/exclude` that CI never sees. Note: `pnpm lint --force` passes `--force` to eslint, use `TURBO_FORCE=true` instead.
- **L4 (T2):** Five boundaries added since 2026-12-03 inventoried (`askSchedule`, `resolveCopilotAnswer`, `purgeCopilotTraces`, `copilot:export-traces`, admin usage column), all with existing second-tenant or system-job tests. GAP rows from TEN-004/TEN-005 closed. `pnpm test:integration` green, 28 files. No source change was needed. `resolveCopilotAnswer` filters by account only; acceptable while shops are not wired.
- **L5 (T3):** Copilot confirmations go through `booking.createAppointment`; the new risk is parallel historical saves, which bypass `booking_no_overlap`. Pinned with a five-way parallel test in `booking.repository.integration.test.ts`; red with the schedule lock removed (mutation check), green with it. `pnpm test:integration`: 259 passed. No RED before the test because the behavior was already correct; the test pins it.
- **L6 (2026-12-13, user):** "Dale revisa primero" (review the CSP reports before deciding). Then: "Dale aplicados ajustes en modo solo reportar". Sentry reviewed (10 issues, 90 days); Maps needs `'wasm-unsafe-eval'`, `connect-src` `*.gstatic.com`, `data:`, `blob:`; one `res.cloudinary.com` photo fetch; Facebook `pcm.js` comes from Instagram's in-app browser and stays blocked. RED then GREEN in `security-headers.test.ts`; nextjs lint, typecheck, test (951) and build passed. Pending: a week of clean reports, then enforce; middleware/upload/redirect/cron dispositions.
- **L7 (2026-12-13, user):** "Corre el e2e". Full run on the rebased branch: 42 passed, 2 failed. (a) The anonymous-routes test expected the cron summary without `copilotTracesPurged`, a key #113 added without updating the e2e; fixed here, it then passed three times. (b) "a visitor books ... the visitor cancels" fails intermittently on a browser console error `Error: Connection closed.` in `<ReservationPage>` (an RSC stream cut, server logs `ECONNRESET`): 1 of 3 desktop runs with Next.js 15.5.29 and 1 of 6 runs with 15.5.28, so it predates this branch. It is the dev-only Turbopack stream cut already diagnosed on 2026-12-10 (the run uses `next dev`); the guard ignored it only as a `pageerror`, and React's error boundary also logs it as a console error. The guard now ignores that exact message on both channels. The next three runs passed (21/21) without it occurring, so the filter itself was not exercised.
- **L8 (2026-12-14, user):** "Arranca con el paso 2." Boundary dispositions recorded in [docs/audit/sessions/2026-12-14-01.md](../../docs/audit/sessions/2026-12-14-01.md); all accepted except the CSP, which stays a release blocker until enforced (after about a week of clean reports from 2026-12-14). `deposit-proof-middleware.test.ts` renamed to `middleware.test.ts` and extended to pin the whole public list; green, red under a mutation that opens `/agenda`. No source change.
- **L9 (2026-12-14, user):** "Las apruebo." Owner sign-off for TEN-001, BOOK-001 and the PostCSS `8.4.31` acceptance; both items moved to DONE in `docs/audit/BACKLOG.md`.
- **L10 (2026-12-22, user):** "leé los reportes de CSP en Sentry", then "arma el pr". 14 days, 105 reports, 4 issues: the Maps ones stopped on 2026-12-12; only Instagram's injected Facebook script remains, kept blocked. RED (5 failing) then GREEN in `security-headers.test.ts`; the full policy is now `Content-Security-Policy` with its `report-uri`. Branch `fix/sec-002-enforce-csp`.
- **L11 (2026-12-22, user):** "ya hice los 4 pasos" (merged branches deleted, visibility changed to public, private vulnerability reporting enabled), then renamed the repository to `tengolugar`. Feature closed.
