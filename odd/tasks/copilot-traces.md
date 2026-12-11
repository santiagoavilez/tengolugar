# Copilot traces (observability slice 2)

Objective: keep a masked trace of every copilot model call for 30 days, so failures and discarded cards become live-eval samples without client names, phones or emails ever stored raw. Branch: `feat/copilot-traces`. Delivery: ask-on-risk. Test runner: Vitest (`pnpm test`, `pnpm test:integration`).

## Specs

- **S1 — Masking before any write.** Plan (agreed 2026-12-10): "HMAC pseudonyms `Cliente_xxx` keyed by a server secret + `usageId` + normalized name (stable within a trace, not linkable across traces); regex for phones and emails." Decision L2: "Allowlist": only known vocabulary is kept (agenda verbs, days, numbers, times, fillers, the account's service names); every other word becomes `Cliente_xxx`, in the prompt and in the tool call arguments (`clientName`, `serviceName`). Phones and emails are replaced before word masking.
- **S2 — One trace per metered call.** Table `agenda_copilot_trace` (accountId-scoped, RLS like the other tables, keyed by `usageId`): masked prompt, masked tool calls, `promptVersion` (hash of the system prompt), created at. Outcome and resolution are read from `agenda_copilot_usage` by `usageId`. Every metered call is stored, not only failures. A write failure never breaks the answer. Without the secret (`COPILOT_TRACE_SECRET`) nothing is stored.
- **S3 — 30-day retention.** Traces older than 30 days are deleted by an existing cron.
- **S4 — Export.** "`pnpm copilot:export-traces`: failed/discarded traces → draft Samples for `agenda-copilot.live.test.ts`, reviewed by the user before adding."
- **S5 — Privacy and docs.** "Privacy policy update (`/privacidad`): masked copilot queries kept 30 days to improve the assistant." `docs/agenda-copilot-local.md`, `packages/api/CLAUDE.md`, `.env.example` stay accurate.

## Tasks

- [x] T1 — S1 — inline — pure masking function with unit tests (`agenda-copilot-trace.ts`; RED: module missing; GREEN 6/6, booking suite 361 passed).
- [x] T2 — S2 — inline — migration `0039`, repository, service wiring, env (RED: 3 service tests; GREEN: booking suite 365, trace + usage integration 6/6, env test 21). Risk: item 1 (new migration), item 2 (privacy of stored text).
- [x] T3 — S3 — inline — `purgeCopilotTraces` in the hourly `booking-reminders` cron, reported as `copilotTracesPurged` (not the daily deposit cron: its response shape is pinned). Tests written first but not run before the code (no observed RED); GREEN: route 9/9, repository integration 2/2.
- [x] T4 — S4 — inline — `pnpm copilot:export-traces` (`listForReview` joined with usage, `draftSamples`, CLI in `packages/api/src/scripts`; RED: `listForReview is not a function`, module missing; GREEN: repository integration 3/3, export unit 3/3; smoke run against the test database printed one draft). Commit `73b8d6d`.
- [x] T5 — S5 — inline — `/privacidad` ("Proveedores" and "Cuánto tiempo los guardamos", `legalUpdatedAt` 11 de diciembre de 2026) and docs (`agenda-copilot-local.md`, `packages/db/CLAUDE.md`). RED: 2 legal-page tests; GREEN 11/11.

## Log

- L1 (2026-12-11, user): "Arrancá la slice 2 de observabilidad del copilot". Plan from memory `copilot-observability-slice2`.
- L2 (2026-12-11, user): masking of prompts without a tool call → "Allowlist (Recomendado)".
- L3 (2026-12-11): native review of T1-T2 (lenses risk, reliability) granted by the user, approved and acknowledged (lineage `review-e26acf99bde7a2ac`, boundary `8e4e7cc`). Advisories fixed right after: phones with dots or parentheses, arguments masked except `date`/`time` (a field the tools do not define is masked too), masking inside the best-effort write. Accepted: a run of 7+ digits (an ISO date, a long price) also reads `[telefono]`; a word in the vocabulary that is also a name (for example "Mar") stays readable.
- L4 (2026-12-11, user): "Tira adversarial de codex", then "aplica estos fixes en un commit". Codex adversarial review (needs-attention, no delegation) found four leaks, all confirmed in code and fixed in one commit: `date`/`time` arguments kept only as `YYYY-MM-DD`/`HH:MM`, numbers, unknown field and tool names masked; every `clientName` word pseudonymized in arguments and prompt even when it is an agenda word ("Domingo"; L3's "Mar" trade-off still holds for names only in the prompt); phones with Unicode dashes; the trace purge runs before the reminders with a 5 s budget, so a failing reminder run cannot skip it. RED observed for each before the fix.
- L5 (2026-12-11, user): "dale segui". T4 exports every retained trace (30 days) to stdout; drafts carry `check: () => false` so a pasted draft fails until reviewed. Added `tsx` and `dotenv-cli` to `@acme/api` devDependencies (same versions as `@acme/db`), `copilot-drafts.ts` to `.gitignore`, and moved the 30-day constant to `TRACE_RETENTION_MS` (`agenda-copilot-trace.ts`), shared by the purge and the export.
- L6 (2026-12-11): `/privacidad` says masked requests are kept 30 days "con los nombres, teléfonos y emails de los clientes reemplazados"; the L3 trade-off (a name that is also an agenda word and appears only in the prompt stays readable) is a known gap in that promise, reported to the user.
