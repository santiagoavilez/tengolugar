# Copilot monthly cost cap per professional

Objective: replace the Free plan's 15 copilot calls a month with a cost cap per professional, a daily call limit and a global monthly budget, so early users meet no friction and spend stays bounded.
Branch: `feat/copilot-cost-cap` (from `main` at `482edcd`). Delivery: `ask-on-risk`, one PR. Test runner: Vitest (`pnpm test`, `pnpm test:integration`).

## Specs

- S1. Usage record per call: "Registro de uso por consulta" with "user_id, created_at, model, input_tokens, cached_tokens, output_tokens y cost_usd", tokens from the API's `usage`, no message content. Approved change (L2): extend the existing `agenda_copilot_usage` (which already stores model and the three token counts) with `professional_id` and `cost_usd` instead of a new table.
- S2. Cost: prices per 1M tokens in config, "input 0.10, cached input 0.01, output 0.50"; "cost = (input - cached) * p_in + cached * p_cached + output * p_out". Verified in the OpenAI reference: `cached_tokens` are "Cached tokens present in the prompt" (a subset of `prompt_tokens`) and reasoning tokens "are still counted in the total completion tokens for purposes of billing".
- S3. Monthly cap per professional: "Por defecto 1 USD, configurable por plan" (Free: 0.5 USD, L9), summing `cost_usd` of the current calendar month in `America/Argentina/Buenos_Aires`; over it, block the call with a friendly Spanish message.
- S4. Daily limit: "Máximo 50 consultas por usuario por día (configurable)".
- S5. Per-call guardrails: `max_output_tokens` configurable. Approved change (L2): no tool-iteration limit, since each question is one model call with no tool loop.
- S6. Kill switch: env monthly total budget, default 20 USD; over it the copilot is disabled for everyone.
- S7. Remove the 15-call limit of the Free plan.
- S8. Concurrent calls may overshoot a little (no locking). A failed usage write never breaks the answer and is logged.
- Tests: cost with and without cached tokens; monthly cap block and reset on a new month; daily limit; kill switch.

## Tasks

| ID | Specs | Route | Status | Commit |
| -- | ----- | ----- | ------ | ------ |
| T1 | S2 | inline | done (RED: module missing; GREEN 3/3) | `feat(copilot): cap spend...` |
| T2 | S1, S8 | inline (migration: Risk item 1) | done (RED 3 failing; GREEN 6/6 integration) | `feat(db): ...` (migration) + snapshot commit; queries in `feat(copilot): cap spend...` |
| T3 | S3, S4, S6, S7, S8 | inline | done (RED 9 failing; GREEN) | `feat(copilot): cap spend...` |
| T4 | S5 | inline | done (RED 1 failing; GREEN) | `feat(copilot): cap spend...` |
| T5 | S1, S3, S6, S8 | inline (migration: Risk item 1) | done (RED: 1 db integration, 6 api, 1 web, 1 admin, 2 lazy limits; GREEN) | `fix(copilot): ...` (review fixes) |
| T6 | S3, S8 | inline | done (RED: 2 integration, 1 log; GREEN) | `fix(copilot): price unpriced rows...` |
| T7 | S8 | pending (follow-up PR) | open: reserve the spend before the provider call and settle it after, so a billed call whose usage write fails still counts (Codex finding 3, 2026-12-16) | - |

## Log

- L1 (2026-12-15, user): "Tarea: tope de costo mensual por usuario para el copiloto" with the requirements above (S1-S8 quote them).
- L2 (2026-12-15, user): "Apruebo el plan de agregarle las columnas a la tabla y no agregar un límite de iteraciones de herramientas".
- L3 (2026-12-15): OpenAI reference checked: `cached_tokens` are "Cached tokens present in the prompt"; reasoning tokens "are still counted in the total completion tokens for purposes of billing". No double count.
- L4 (2026-12-15): Decisions: the limits schema lives in `ai/llm-env.ts` so `apps/nextjs/src/env.ts` validates it at build without importing the OpenAI SDK; Buenos Aires is a fixed billing zone (the global budget cannot follow each account's zone); the landing drops call counts ("asistente incluido"), since the cap is the same cost on every plan; admin shows the month's cost.
- L5 (2026-12-15): Gate: format, lint (0 errors), typecheck, `pnpm test` (db 187, api 1008, web 984, pr-guard 9), `pnpm test:integration` (40 + 223), api booking/admin with `TZ=UTC TEST_SHIFT_DAYS=1` and `365`. Authored lines about 790 (over the 400 heuristic, mostly tests and docs). Not done: build, a live call against the provider.
- L6 (2026-12-15): Gentle AI review approved with 8 advisories (grouped G1-G4); Codex adversarial review "needs-attention" with five findings (C1-C5), all verified against the code.
- L7 (2026-12-15, user): "Dale aplica de C1 a C5 y G1 a G3" and "Y que hay de los comentarios de la revisión de gentle-ai? Esos también resuelve los que valgan la pena". G1-G3 are those comments; G4 (calls aborted at the timeout are not recorded) stays a documented known gap: the provider's charge for an aborted call is unknown.
- L8 (2026-12-15): T5 fixes. C1: `ModelCallFailedError` carries the usage of a billed reply the selector refuses (`finish_reason` `length`), recorded as `failed`. C2: migration `0042` prices older rows at the default prices. C3: `professional_id` is `ON DELETE SET NULL` (0041 regenerated; not applied anywhere yet). C4: rows carry `createdAt` = the instant checked. C5: admin's copilot month is the Buenos Aires one (`monthWindow`, `lib/calendar-day.ts`). G1: rate limit before the global sum, plus a `created_at` index. G2: the sheet shows `SERVICE_UNAVAILABLE` messages; the provider failure message is now «No se pudo consultar el asistente. La agenda sigue disponible.». G3: limits are read per call (`limits: () => copilotLimits(process.env)`), only while the copilot is on.
- L9 (2026-12-16, user): "Puedes cambiar el tope por usuario de 1 USD a 0.5 usd en el tier free" and "asegúrate que el mensaje de cuando se agota el límite llegue al usuario en español". `PLAN_LIMITS.free.copilotUsd` is 0.5; Básico and Pro stay at 1. The cap message reaches the sheet unchanged (container test).
- L10 (2026-12-16): Gentle AI review of f1c8dfb..a1331d4 approved with 5 advisories (acknowledged). Codex adversarial: needs-attention, 3 high. (1) Rewritten 0041 reruns on a database that applied the old one: does not reach production (branch never pushed, deploy migrates only from main); reset local databases. (2) The previous deploy writes rows with null cost_usd after 0042. (3) A billed call can end without a usage row (best-effort write after the call). User: "dale arregla el punto 2 y el log y anotar el punto 3 como pendiente". T6: sums price a null cost_usd from its tokens at the default prices; malformed limits log names COPILOT_* and LLM_PRICE_* (Gentle AI R4-001/R3-001). T7 open.
