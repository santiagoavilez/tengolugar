# Local agenda copilot

The preview is off by default. In a local checkout, use the [development setup](../README.md#run-locally) with an isolated PostgreSQL database and a Clerk development account whose schedule contains only synthetic data. Start the web app locally, sign in and open `/agenda`.

Set `LLM_API_KEY` in the root local dotenv or the dev process before starting Next.js. `AGENDA_COPILOT_ENABLED` accepts only `true` or `false` and defaults to `false`. To enable the preview, set it to `true` and restart. Use a key with an approved budget; never commit it or use a `NEXT_PUBLIC_` variable. `OPENAI_API_KEY` is not a fallback.

Try “¿Cómo tengo la agenda mañana?” with synthetic data. The selector receives the short question and the current local calendar date, but no booking data, account IDs or follow-up tool result. Do not send personal data in questions. The server handles clarification and renders the scoped schedule. Each interaction has one request, a 100-output-token cap and an eight-second timeout, and the API limits requests per user.

The schedule labels appointments with the service name (for example, “Barba”), or “Turno” when there is no service name. Blocks still show “Bloqueo”. Service names are shown to the signed-in professional only; they are not sent to the model.

## Vercel configuration

Set these server-only variables in **Production** and **Preview**:

| Variable               | Requirement                                                    |
| ---------------------- | -------------------------------------------------------------- |
| `LLM_API_KEY`          | Required; never commit the value.                              |
| `LLM_BASE_URL`         | Optional; defaults to `https://api.openai.com/v1`.             |
| `LLM_MODEL`            | Optional; defaults to `gpt-6-luna`.                            |
| `LLM_REASONING_EFFORT` | Optional; defaults to `none`. Keep `none` for Luna tool calls. |

Startup validates the key even when the preview is off. These variables do **not** enable the copilot on Vercel, in production, in CI or for demo users. Only Next.js server code reads the validated settings. The browser receives an availability boolean, and tRPC gets a server-side selector only when the preview is available. The regular agenda never makes a model request.

## Verify

Run deterministic API and UI cases without a model or Clerk account:

```bash
pnpm --filter @acme/api exec vitest run src/modules/booking/__tests__/agenda-copilot.test.ts src/modules/booking/__tests__/booking.router.test.ts
pnpm --filter @acme/nextjs exec vitest run src/app/agenda/__tests__/agenda-copilot.test.tsx
```

The live eval is skipped by default. Only after approving model spend, provide `LLM_API_KEY` securely in the process environment and set `AGENDA_COPILOT_LIVE_EVAL=true`. Then run:

```bash
pnpm --filter @acme/api exec vitest run src/modules/booking/__tests__/agenda-copilot.live.test.ts
```

The live eval sends up to three fixed synthetic requests to the same selector. It reports outcomes, latency and provider-reported token counts without logging prompts or booking data. A passing isolated eval is not production clearance.

Each request emits an `agenda_copilot.llm` JSON log with the model, token counts (including `usage.prompt_tokens_details.cached_tokens`), tool call count and latency. Counters are `null` when unavailable. The fixed tool definition and instructions precede the variable local date and question; the local preview does not keep conversation history. A repeated short request can still have zero cached tokens: a stable prefix alone does not prove a provider cache hit.
