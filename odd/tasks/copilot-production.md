# Copilot in production with measured cost

Objective: ship the agenda copilot (book, log the day, read the agenda) to production for paying and trial accounts, measuring its cost per account before any quota. Branch: `feat/copilot-production`. Delivery: ask-on-risk. Test runner: Vitest (`pnpm test`, `pnpm test:integration`).
Pricing context: `docs/product/PRICING.md` (single published plan ARS 20,000; measure before enforcing; no silent cut of promised features).

## Specs

- **S1 — Copilot available in production by flag.** `isAgendaCopilotEnabled` (`packages/api/src/modules/booking/agenda-copilot-config.ts`) stops requiring `NODE_ENV=development` and the absence of Vercel markers: the copilot is on wherever `AGENDA_COPILOT_ENABLED=true` (and off when unset or `false`). It stays the single place that decides availability; the page still receives only a boolean. Demo users stay refused (`nonDemoProfessionalProcedure`) and expired accounts stay refused (`askSchedule` is a mutation, so `assertAccess` already blocks it): keep both, with a test each if one is missing. The existing per-user rate limit stays.
- **S2 — Each model call is recorded per account.** Every completed `askSchedule` model call stores one row: account, model, prompt tokens, cached prompt tokens, completion tokens, created at. A failed or timed-out call stores nothing and never breaks the answer; a failure to record is logged and never breaks the answer either. No prompt text, client name or phone is stored. New table with `accountId` (every table except Account carries it), RLS enabled like `whatsapp_message`, index on (accountId, createdAt). Migration generated with `pnpm db:generate` (never `db:push`).
- **S3 — /admin shows the copilot usage of the month.** Next to "WhatsApp (mes)" the accounts table shows the account's copilot calls this month and their total tokens, computed like `listMonthlyCosts` in `whatsapp-message.repository.ts`. No cost in USD (the model price is not confirmed yet).
- **S4 — Docs.** `docs/agenda-copilot-local.md` (rename or retitle if it no longer is local only) states the production flag, the env vars to set on Vercel, the usage table and the /admin column, and the advice to set a monthly hard budget in the provider dashboard. `.env.example` and the relevant package `CLAUDE.md` stay accurate.

Out of scope (later slices): one guaranteed WhatsApp reminder per booking (slice 2); monthly caps of 200 reminders / 200 copilot calls (slice 3, after real usage is measured); any plan tiers.

## Tasks

| ID | Specs | Route | Status | Commit |
| --- | --- | --- | --- | --- |
| T1 | S1-S4 | delegated (Codex, user request) | done | see Log L3 |

## Log

- L1 (2026-12-09, user): "ok entonces largamos a prod esto. Pero para largarlo a prod falta definir el pricing. [...] con 10k piensas que me es rentable meterle el copilot y recordatorios de whatsapp?" Then: "hoy el dolar esta a 1630. cambia el plan? OK y esto como lo puedes meter en un plan de implementacion para que funcione con el access control que ya existe". Then: "arranca con la slice 1. delegale a codex la implementacion".
- L2: agreed plan — slice 1 copilot to prod gated by access and measured; slice 2 one guaranteed reminder per booking; slice 3 caps after the trials end (18 and 20 Dec). Dollar ARS 1,630: ARS 20,000 ≈ US$ 12.3, worst case ≈ US$ 4.5 WhatsApp + cents of model per account.
- L3 (2026-12-09): T1 done by Codex (gpt-6.2-sol); the parent generated migration `0035_agenda_copilot_usage` (Codex could not run db:generate) and changed the FK to `cascade` like `whatsapp_message`. Gate green: format, lint, typecheck, unit (2,012 pass), integration (246 pass), build. Independent verifier: S1-S4 met, no blockers; advisories: usage write awaited on the answer path (latency only), stored model is the configured name, doc filename still says "local". Before enabling in prod: migration 0035 is applied by `deploy.yml` on merge to main (no manual step); set `AGENDA_COPILOT_ENABLED=true` and `LLM_API_KEY` on Vercel, set the provider's monthly hard budget.
- L4 (2026-12-09): gentle-ai review of commit 39874d4 only (snapshot 44064c1 excluded, reviewed from a worktree at 39874d4 against 7e4594c), lenses risk/resilience/reliability: APPROVED, authority burned (lineage review-57987455e9676536). Non-blocking follow-ups: (a) R1-001 real client names in prompts now reach the model provider in prod: needs a disclosure/data-processing decision, and the doc still says "use made-up names only"; (b) usage insert awaited with no timeout on the answer path (R3/R4); (c) usage-write and admin-read failure logs drop the error class (R4). Dismissed: doc output cap 2,000 matches `maxOutputTokens` for effort "none"; the demo refusal test already exists (`booking.router.test.ts:119`).
- L5 (2026-12-09, user): "sacale el "usa nombres inventados" que sale en el titulo del sheet [...] porque en prod no aplica, solo en local. Avisalo en terminos y privacidad en un commit aparte. arregla el 2 y el 3." Done: 5252c47 (sheet notice removed; usage write bounded to 1 s; failures log error class + DB code; admin read logs the error) and 591b0e5 (OpenAI in /privacidad, "Asistente de agenda" in /terminos, legal date 9 Dec 2026). Tests and typecheck green (api 908, nextjs 927), lint/format green.
