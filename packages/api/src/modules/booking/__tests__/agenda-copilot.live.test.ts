import { expect, it } from "vitest";

import { getLlmConfig, llmEnv } from "../../../ai/llm-env";
import { createAgendaCopilot } from "../agenda-copilot";
import { createOpenAISelector } from "../agenda-copilot-openai";

const enabled =
  process.env.AGENDA_COPILOT_LIVE_EVAL === "true" &&
  !process.env.CI &&
  !process.env.VERCEL &&
  !process.env.VERCEL_ENV;

it.skipIf(!enabled)(
  "scores actual model tool selection against three fixed synthetic cases",
  async () => {
    const cases = [
      { id: "today", prompt: "¿Cómo tengo la agenda hoy?", date: "2026-11-01" },
      { id: "tomorrow", prompt: "¿Mi agenda mañana?", date: "2026-11-02" },
      { id: "missing-date", prompt: "¿Tengo agenda?", date: null },
    ];
    const scores = [];
    const select = createOpenAISelector(
      getLlmConfig(llmEnv.parse(process.env)),
    );

    for (const sample of cases) {
      const started = performance.now();
      let tokens: number | undefined;
      let tool: string | undefined;
      const ask = createAgendaCopilot({
        select: async (prompt, today) => {
          const selection = await select(prompt, today);
          tokens = selection.tokens;
          tool = selection.calls[0]?.name;
          return selection;
        },
        day: (accountId, professionalId, date) =>
          Promise.resolve({
            bookings:
              accountId === "synthetic-account" &&
              professionalId === "synthetic-professional" &&
              date === "2026-11-02"
                ? [
                    {
                      kind: "appointment",
                      status: "confirmed",
                      startsAt: new Date("2026-11-02T13:00:00Z"),
                      endsAt: new Date("2026-11-02T14:00:00Z"),
                      service: {
                        id: "synthetic-service",
                        name: "Barba",
                        durationMin: 60,
                      },
                    },
                  ]
                : [],
          }),
        now: () => new Date("2026-11-02T01:00:00Z"),
      });
      const result = await ask(
        {
          accountId: "synthetic-account",
          professionalId: "synthetic-professional",
          timezone: "America/Argentina/Buenos_Aires",
        },
        sample.prompt,
      );
      const passed =
        sample.date === null
          ? result.kind === "clarify" && tool === undefined
          : tool === "get_schedule" &&
            result.kind === "schedule" &&
            result.date === sample.date &&
            result.bookings.length === (sample.id === "tomorrow" ? 1 : 0);
      scores.push({
        case: sample.id,
        passed,
        latencyMs: Math.round(performance.now() - started),
        tokens: tokens ?? null,
      });
    }

    console.table(scores);
    console.log(
      `Schedule eval: ${scores.filter((score) => score.passed).length}/${cases.length}`,
    );
    expect(scores.filter((score) => !score.passed)).toEqual([]);
  },
  30_000,
);
