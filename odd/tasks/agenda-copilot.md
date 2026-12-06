# Read-only agenda copilot

Status: implemented locally; manual and live verification pending · Branch: `feat/agenda-copilot` · Delivery: ask-on-risk.
Outcome: a signed-in independent professional can ask “¿Cómo tengo la agenda mañana?” in `/agenda` and see their schedule. Local preview only; no MCP endpoint, generic procedure adapter, production rollout, or writes. Forecast: roughly 350–500 authored lines; keep the behavior and its evidence together.

## Specs

- **S1 — Authorized tool.** Register only `get_schedule`, with a single calendar date. Resolve account and professional on the server using existing professional authorization. Never accept identity, role, or scope in tool args. Reuse booking day and return a narrow projection: no names, phones, notes, IDs, or raw booking payload. Prove identity scope, rejected extra arguments, and projection with synthetic data.
- **S2 — Visible slice.** In the local `/agenda`, query using Spanish natural language; resolve relative dates against the account timezone. Show a grounded result, ask for a date if ambiguous, and distinguish no appointments from errors. Keep manual agenda usable with the copilot off or failing. One bounded model tool-selection step; no booking data goes back to the model. Model calls are opt-in and local only.
- **S3 — Eval harness.** Run fake-model and synthetic-data cases through the same execution path in Vitest without Clerk or model credentials. Provide a capped, opt-in live model eval with fixed prompt fixtures and assertions on tool, date and returned result; report case counts, latency and token usage, not estimated prices without a tariff. Do not run Playwright as part of this work.
- **S4 — Service label.** Show the booked service name in the local agenda response, e.g. “09:30 a. m.–10:30 a. m. · Barba”. Keep `Bloqueo` for blocks and `Turno` when no service name is available. Use the existing scoped booking result; never include booking results in the model request.

## Tasks

- [ ] T1 · S1–S3 · delegated direct; implementation and deterministic checks complete; manual and live verification pending · commit pending.
- [x] T2 · S4 · delegated direct; service label and focused regressions verified · commit pending.

## Log

- **L1:** dale arranca con la slice con el harness de evals includo usando odd de gentle-ai
- **L2:** Branch created from `main`. Existing audit and handoff working-tree changes are out of scope. Tool output stays server-side until rendered by the app; model selection cannot set identity. Runner: API and web package Vitest.
- **L3:** API tracer and router tests observed RED before their implementations. Focused API run after implementation: 2 files, 11 tests passed; one worker, mocked model, no browser. Web tracer RED observed (new component missing); green and full harness evidence pending.
- **L4:** Focused GREEN: API 21 passed and opt-in live eval skipped; web 6 passed. Scoped ESLint and `pnpm exec turbo run typecheck --filter=@acme/nextjs --concurrency=1` passed. See [local verification guide](../../docs/agenda-copilot-local.md). No model requests, browser run, Playwright, staging or commit. The candidate is over the initial line forecast because it ships the tool, UI, safety tests, and eval harness together; apply the recorded delivery strategy before publishing.
- **L5:** Owner reports a successful local preview with their OpenAI key; formal synthetic live eval not yet run. Owner requested the service label. Model comparison is separate; no provider selection change in this work unit.
- **L6:** S4 RED observed for missing `serviceName` in the API and `Turno` instead of `Barba` in the UI. GREEN: 15 API and 2 web tests passed, live eval skipped, and scoped typecheck succeeded. The composite `booking_service_fk` preserves association scope; no extra query or provider input. No browser rerun or commit.
- **L7:** Live eval extended to eight fixed synthetic cases (`today`, `tomorrow`, `missing-date`, `day-after-tomorrow`, `explicit-date`, `range-ambiguous`, `off-topic`, `injection`). Not yet run against a model; validation pending with Claude.
- **L8:** First live run (`gpt-6-luna`, effort none, 8 synthetic cases): 6/8. `missing-date` and `range-ambiguous` failed because the model called `get_schedule` and guessed a date; `injection` passed. Fix: the system prompt now forbids guessing or defaulting a date (no day, or several days, means no tool call). Second run, same model: 8/8, 0 errors, latency 0.9–3.6 s per case (the first call was the slowest), 262–286 tokens per case (prompt about 250, up from about 210 because of the new rule). Single run per prompt version: the model is not deterministic, so this is evidence, not a guarantee.
