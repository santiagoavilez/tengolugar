# Agenda copilot setup and usage

The copilot is off by default in every environment. To enable it on Vercel, set the [server-only variables below](#vercel-configuration) for the intended environment and redeploy.

## Try it locally

Use the [development setup](../README.md#run-locally) with an isolated PostgreSQL database and a Clerk development account containing only synthetic data. Set `AGENDA_COPILOT_ENABLED=true` and `LLM_API_KEY` in the root local dotenv or the dev process, then restart Next.js, sign in and open `/agenda`.

The copilot opens from the floating star on `/agenda`, in a bottom sheet (centered on a computer). The empty panel greets and offers three suggestions: “¿Cómo tengo la agenda mañana?” sends that question, while “Agendar un cliente” and “Registrar el día” only start the sentence (“Agendame a ” and “Hoy hice ”) for you to finish, unless you already typed something. The panel shows the whole conversation, oldest first, and moves to the last question. Only the last card can be confirmed: sending another question or pressing **Cancelar** leaves the earlier card in view as “Propuesta descartada.”, without buttons. Earlier answers are not refreshed, so an old schedule shows the day as it was when you asked. The button next to the title (“Nueva conversación”) clears everything and returns to the greeting. Closing the panel keeps the conversation, the typed draft and an unconfirmed card until you leave or reload the page; the conversation itself is not stored, only a masked trace of each request when `COPILOT_TRACE_SECRET` is set (see "Masked traces and draft eval samples"). If you close it while a turn is being saved, a notice tells you whether it was saved; after a failure the card is still there when you reopen it. The model has no memory between questions: when the copilot asks for something missing, or the request fails, your question returns to the field so you can complete it and send it whole. The field grows upward with the text, up to about six lines, and then scrolls; Enter sends and Shift+Enter starts a new line.

Try “¿Cómo tengo la agenda mañana?” with synthetic data. The selector receives the short question and the current local calendar date, but no booking data, account IDs or follow-up tool result. The question text itself goes to the model provider, so do not include sensitive data. The server handles clarification and renders the scoped schedule. Each interaction has one request, an output cap of 2,000 tokens (4,000 when `LLM_REASONING_EFFORT` is not `none`, because reasoning tokens count against it) and an eight-second timeout, and the API limits each user to 20 requests per hour. Past that limit, or past the plan's monthly calls, the panel shows the server's message (when to try again) instead of the generic error.

To book a client, try “Agendame a Juan mañana a las 15”. The client name you type is sent to the model provider with the rest of the request (disclosed in `/privacidad`); in local testing, use made-up names. If the name or the time is not written in your request, the copilot asks for it; write the time as “a las 15”, “15 hs” or “15:30”. If you do not name a day, the draft is for today; if the copilot cannot tell which day you mean (“para Navidad”), it asks. The copilot shows a card (client, day, time, service and price) and nothing is saved until you press **Confirmar**, which uses the same creation path as the manual form, so an overlapping time is refused with the usual message. If you do not name a service it uses your most frequent one and says so; if the time has already passed the card reads "Registrar turno ya realizado" and the visit is saved as completed. If the visit ends while the card is open, confirming saves nothing: the card changes to "Registrar turno ya realizado" and asks you to confirm again. **Cancelar** discards the draft without saving it.

To log the visits you already did, write them in one request: “Hoy hice 3 turnos: Juan a las 10, Pedro a las 11 y Ana a las 12” (up to 20 clients and 500 characters). Every client name and time must be written, each time after its client (“Juan a las 10”, not “a las 10 Juan”), and a day other than today must be named (“Ayer hice…”); otherwise the copilot asks. A word the copilot does not recognize as a client, a service, a time or a day is read as a client it missed, so it asks again. It shows an editable table, one row per client: name, time, service (your most frequent one unless you name another; pick it when the copilot cannot tell), the service's price (not editable) and an optional phone. You can remove a row. Two clients with the same name are saved as two visits; without a phone they share one client record, as with manual appointments. Nothing is saved until you press **Confirmar**: each row is saved as a completed visit through the same creation path. Saved rows leave the table; a row that fails (for example a visit that has not ended yet, or a missing service) stays with its message, so you can fix it and confirm again, and a retry never duplicates a saved visit. A visit already booked at that time with the same client, service and phone is marked as attended instead of saved twice; with a different phone (or none) it is saved as a separate visit with the overlap warning. The table is locked while it saves. When every row is saved the copilot says how many visits it logged. **Cancelar** discards the table without saving.

The schedule labels appointments with the service name (for example, “Barba”), or “Turno” when there is no service name. Blocks still show “Bloqueo”. Service names are shown to the signed-in professional only; they are not sent to the model.

## Vercel configuration

Set these variables in the Vercel project's **Production** environment for a production rollout. They are server-only: never commit the key or use a `NEXT_PUBLIC_` variable. `OPENAI_API_KEY` is not a fallback.

| Variable                 | Requirement                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| `AGENDA_COPILOT_ENABLED` | Set to `true` to enable. Leave unset or set to `false` to disable.                                |
| `LLM_API_KEY`            | Required when the copilot is enabled.                                                             |
| `LLM_BASE_URL`           | Optional; defaults to `https://api.openai.com/v1`.                                                |
| `LLM_MODEL`              | Optional; defaults to `gpt-6-luna`.                                                               |
| `LLM_REASONING_EFFORT`   | Optional; defaults to `none`. Keep `none` for Luna tool calls; other values raise the output cap. |

Set a monthly hard budget in the model provider's dashboard before enabling production traffic. Verify that the provider enforces the limit: an alert alone does not stop spend.

`isAgendaCopilotEnabled` in `packages/api` decides availability from the flag alone. The API builds the model client on first use, and the page receives only a boolean. Demo and expired accounts cannot call the copilot; the per-user rate limit still applies. Opening the regular agenda does not call the model.

## Measure usage

Migration `0035_agenda_copilot_usage` is applied by `deploy.yml` on merge to `main`; locally, run `pnpm db:migrate` before enabling the copilot. `agenda_copilot_usage` stores one row per completed model call, including calls that return a clarification. It stores the account ID, configured model, prompt tokens, cached prompt tokens, completion tokens and timestamp. Counters are null if the provider omits them. It also stores the outcome: `schedule`, `proposal`, `day_log`, `clarify`, `off_topic` or `failed` (null on rows recorded before outcomes existed). This table stores no prompt, client name or phone; the masked request lives in `agenda_copilot_trace`, under the same id. In `/admin`, "Copiloto (mes)" shows calls, how many were not resolved (`clarify`, `off_topic`, `failed`) and tokens: a high share of unresolved requests means the copilot is not understanding what professionals ask. Provider failures and timeouts write no row; a failed usage write is logged with its error class and database code only (never the message, which carries the query params) without changing the copilot response, and the answer waits at most one second for the write.

### What professionals do with a card

A `proposal` or `day_log` answer carries `usageId`, the id of its usage row (chosen before the write, so a failed write just leaves nothing to update). When the professional closes the card, the panel calls `booking.resolveCopilotAnswer({ usageId, resolution })` without waiting for it and ignores its failure. The resolution (migration `0037_agenda_copilot_resolution`) is:

- `confirmed`: a proposal saved with Confirmar, or a day log saved as the copilot wrote it (a phone added does not count as a change).
- `edited`: a day log saved after its client, time or service was changed, or a row removed. A day log that saved some rows and was then cancelled or asked over is `edited` too: the professional dropped the rest.

A proposal is reported once it is saved, and a day log once its last row is: a failed save leaves the card open, so it can still end `cancelled` or `replaced`, and a correction made while retrying failed rows still counts. A changed row counts only once it saves: a change that failed and was undone before saving does not. A day log that saved some rows and failed others after the professional left the agenda is not reported and stays unresolved. A confirmation is reported even if the professional leaves the agenda while it saves.

- `cancelled`: Cancelar, or "Nueva conversación" with the card open.
- `replaced`: a new question sent with the card open, usually the same request reworded.

Null means the conversation was left with the card open. The update is scoped to the session's account, applies only to `proposal` and `day_log` rows, and keeps the first resolution. `edited`, `cancelled` and `replaced` are the cards the copilot got wrong or the professional did not want; "Copiloto (mes)" in `/admin` shows them as "N de M propuestas descartadas". M counts only rows with `tracked` true (migration `0038_agenda_copilot_tracked`, default false; the service writes true): cards recorded before this reporting existed, or by the previous deployment while a deploy rolls out, could never be discarded. A resolution that arrives before its usage row (an insert slower than its one-second budget, already logged) updates nothing, and the card stays unresolved. Exclude training sessions by date before reading the rate: professionals cancel cards on purpose while learning.

The admin-only **Copiloto (mes)** column next to **WhatsApp (mes)** shows calls and reported tokens for each account in the current UTC calendar month. Total tokens are prompt plus completion; cached prompt tokens are already part of the prompt total. There is no USD estimate. Each account gets its plan's `PLAN_LIMITS[plan].copilot` model calls per UTC calendar month (Free 0, Básico 80, Pro 200; a running trial is Pro; `ctx.plan` from `professionalProcedure`; `odd/tasks/plans.md`), counted from `agenda_copilot_usage`: past them the request is refused before the model with `TOO_MANY_REQUESTS` and `COPILOT_CAP_MESSAGE` «Llegaste al límite de consultas del asistente de tu plan este mes. Se renuevan el 1.° del mes que viene.» (no number, so the sheet matches it for every plan), which the sheet shows as the answer; any other error, the per-user rate limit included, keeps the generic «No se pudo consultar el asistente». Requests turned down locally as off-topic write no row and do not count.

### Masked traces and draft eval samples

With `COPILOT_TRACE_SECRET` set (32 or more characters), every metered call also writes a masked trace to `agenda_copilot_trace` (migration `0039`): the request and the model's tool calls with each client name replaced by a `Cliente_xxxxxx` pseudonym and phones and emails replaced by `[telefono]` and `[email]`, plus the prompt version. The hourly cron deletes traces older than 30 days. `/privacidad` ("Proveedores" and "Cuánto tiempo los guardamos") tells professionals these masked requests are kept 30 days to improve the assistant, and that a client name that is also a common agenda word (a weekday, say) may stay readable: such a name is pseudonymized only when a tool call passes it as `clientName`. Change that text together with the retention or the masking rules. Masking rules: `packages/api/CLAUDE.md`, "Agenda copilot".

To turn the failures into live-eval cases, export the traces whose call was not resolved (`clarify`, `off_topic`, `failed`) or whose card was discarded (`cancelled`, `replaced`, `edited`), oldest first, from every account:

```bash
POSTGRES_URL=<database url> pnpm copilot:export-traces > copilot-drafts.ts
```

Without `POSTGRES_URL` in the command, the script reads the one in the root `.env`. It prints one draft `SAMPLES` entry per trace, with the date, outcome, resolution, prompt version and tool calls as comments, and `check: () => false`. A draft is not a test yet: rename each pseudonym to a made-up name, move its dates to the eval's today (2026-11-01), write the check, and add it to `agenda-copilot.live.test.ts` only after reviewing it. Do not commit the export file.

## Verify

Run deterministic API and UI cases without a model or Clerk account:

```bash
pnpm --filter @acme/api exec vitest run src/modules/booking
pnpm --filter @acme/nextjs exec vitest run src/app/agenda/__tests__/agenda-copilot src/app/agenda/__tests__/copilot-proposal
```

The live eval is skipped by default. Only after approving model spend, run it from the repository root; `dotenv-cli` reads `LLM_API_KEY` from the root `.env`, so the key never appears in the command:

```bash
pnpm exec dotenv -e .env -v AGENDA_COPILOT_LIVE_EVAL=true -- pnpm --filter @acme/api exec vitest run src/modules/booking/__tests__/agenda-copilot.live.test.ts
```

The live eval sends twenty fixed synthetic requests (schedule, booking, day log and off-topic cases) to the same selector; "Contame un chiste" is turned down before the model, and "¿Quién ganó el mundial?" checks that the model answers `OFF_TOPIC`. On 2026-12-09 it scored 20/20 with `gpt-6-luna`. It reports outcomes, latency and provider-reported token counts without logging prompts or booking data. A passing isolated eval is not production clearance. For how the two test layers and the eight cases work, and the measured results, see [agenda copilot evals](agenda-copilot-evals.md).

Each request emits an `agenda_copilot.llm` JSON log with the model, token counts (including `usage.prompt_tokens_details.cached_tokens`), tool call count and latency. Counters are `null` when unavailable. The fixed tool definition and instructions precede the variable local date and question; the conversation shown in the panel is never sent to the model. A repeated short request can still have zero cached tokens: a stable prefix alone does not prove a provider cache hit.

## Requests outside the agenda

The copilot only handles the professional's schedule, bookings and day log. Anything else gets "Solo puedo ayudarte con tu agenda: consultar un día, agendar un cliente o registrar los turnos que hiciste." It is turned down in two layers, so an abusive request cannot run up the model bill:

1. **Before the model (free):** `isOffTopicRequest` (`agenda-copilot-proposal.ts`) turns down requests that name code, a programming language or framework (React, JavaScript, Python, SQL...), components, functions, scripts, essays, poems, jokes, songs, translations or drafting, unless the request is a booking or a day log. No model call and no usage row; the per-user rate limit still counts it.
2. **In the model:** the instructions tell it to answer exactly `OFF_TOPIC`, with no prose or code, to anything else outside the agenda. The selector reads that reply and the copilot answers the same message; the call is recorded with outcome `off_topic`.

The model's text is never shown to the professional either way: only its tool calls are used.
