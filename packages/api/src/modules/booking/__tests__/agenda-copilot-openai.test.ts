import { afterEach, describe, expect, it, vi } from "vitest";

import { ModelCallFailedError } from "../agenda-copilot";
import {
  buildCopilotMessages,
  COPILOT_TOOLS,
} from "../agenda-copilot-messages";
import { createOpenAISelector } from "../agenda-copilot-openai";

const config = {
  apiKey: "configured-key",
  baseURL: "https://llm.example.test/v1",
  model: "configured-model",
  reasoningEffort: "low" as const,
  // Unset: the cap follows the reasoning effort.
  maxOutputTokens: undefined,
};

describe("agenda copilot provider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("keeps the serialized tools, static instructions and history identical", () => {
    const history = [{ role: "user" as const, content: "Previous message" }];
    const first = buildCopilotMessages({
      history,
      dynamicContext: "2026-12-04",
      userMessage: "First request",
    });
    const second = buildCopilotMessages({
      history,
      dynamicContext: "2026-12-05",
      userMessage: "Second request",
    });

    expect(JSON.stringify([COPILOT_TOOLS, ...first.slice(0, -2)])).toBe(
      JSON.stringify([COPILOT_TOOLS, ...second.slice(0, -2)]),
    );
    expect(first.map(({ role }) => role)).toEqual([
      "system",
      "user",
      "system",
      "user",
    ]);
    expect(first[1]).toEqual(history[0]);
    expect(first.slice(-2)).toEqual([
      {
        role: "system",
        content: "Today in the schedule owner's timezone is 2026-12-04.",
      },
      { role: "user", content: "First request" },
    ]);
    expect(second.slice(-2)).toEqual([
      {
        role: "system",
        content: "Today in the schedule owner's timezone is 2026-12-05.",
      },
      { role: "user", content: "Second request" },
    ]);
  });

  it("uses explicit credentials and request options and logs only metrics", async () => {
    vi.stubEnv("OPENAI_API_KEY", "legacy-key");
    vi.stubEnv("OPENAI_BASE_URL", "https://ignored.example.test/v1");
    vi.stubEnv("OPENAI_CUSTOM_HEADERS", "Authorization: Bearer legacy-header");
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const fetchProvider = vi
      .fn<(url: string, init: RequestInit) => Promise<Response>>()
      .mockResolvedValue(
        Response.json({
          choices: [
            {
              finish_reason: "tool_calls",
              message: {
                content: "private reply",
                tool_calls: [
                  {
                    type: "function",
                    function: {
                      name: "get_schedule",
                      arguments: '{"date":"2026-12-05"}',
                    },
                  },
                ],
              },
            },
          ],
          usage: {
            prompt_tokens: 1300,
            prompt_tokens_details: { cached_tokens: 1024 },
            completion_tokens: 18,
            total_tokens: 1318,
          },
        }),
      );
    vi.stubGlobal("fetch", fetchProvider);
    const select = createOpenAISelector(config);
    await expect(select("private prompt", "2026-12-04")).resolves.toMatchObject(
      {
        calls: [{ name: "get_schedule", arguments: '{"date":"2026-12-05"}' }],
        tokens: 1318,
        usage: {
          model: "configured-model",
          promptTokens: 1300,
          cachedPromptTokens: 1024,
          completionTokens: 18,
        },
      },
    );

    expect(fetchProvider).toHaveBeenCalledOnce();
    const call = fetchProvider.mock.calls[0];
    if (!call) throw new Error("Expected a provider request");
    const [url, request] = call;
    expect(url).toBe("https://llm.example.test/v1/chat/completions");
    expect(new Headers(request.headers).get("authorization")).toBe(
      "Bearer configured-key",
    );
    expect(request.redirect).toBe("error");
    expect(request.signal).toBeInstanceOf(AbortSignal);
    if (typeof request.body !== "string") throw new Error("Expected JSON");
    expect(JSON.parse(request.body)).toEqual({
      model: "configured-model",
      reasoning_effort: "low",
      store: false,
      max_completion_tokens: 4_000,
      parallel_tool_calls: false,
      tools: COPILOT_TOOLS,
      messages: buildCopilotMessages({
        history: [],
        dynamicContext: "2026-12-04",
        userMessage: "private prompt",
      }),
    });
    expect(JSON.parse(request.body)).toMatchObject({
      tools: [
        { type: "function", function: { name: "get_schedule", strict: true } },
        {
          type: "function",
          function: {
            name: "propose_appointment",
            strict: true,
            parameters: {
              type: "object",
              properties: {
                clientName: { type: "string" },
                date: { type: "string" },
                time: { type: "string" },
                serviceName: { type: ["string", "null"] },
              },
              required: ["clientName", "date", "time", "serviceName"],
              additionalProperties: false,
            },
          },
        },
        {
          type: "function",
          function: {
            name: "propose_day_log",
            strict: true,
            parameters: {
              type: "object",
              required: ["date", "entries"],
              additionalProperties: false,
              properties: {
                entries: {
                  type: "array",
                  items: {
                    required: ["clientName", "time", "serviceName"],
                    additionalProperties: false,
                  },
                },
              },
            },
          },
        },
      ],
    });
    expect(log).toHaveBeenCalledExactlyOnceWith(expect.any(String));
    expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toEqual({
      event: "agenda_copilot.llm",
      model: "configured-model",
      usage: {
        prompt_tokens: 1300,
        prompt_tokens_details: { cached_tokens: 1024 },
        completion_tokens: 18,
      },
      tool_calls: 1,
      latency_ms: expect.any(Number),
    });
  });

  it("distinguishes zero tool calls from unavailable token counters", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ choices: [{ finish_reason: "stop", message: {} }] }),
        ),
    );
    await expect(
      createOpenAISelector(config)("Agenda", "2026-12-04"),
    ).resolves.toMatchObject({
      calls: [],
      usage: {
        model: "configured-model",
        promptTokens: null,
        cachedPromptTokens: null,
        completionTokens: null,
      },
    });
    expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toMatchObject({
      tool_calls: 0,
      usage: { prompt_tokens_details: { cached_tokens: null } },
    });
  });

  it("asks the model to answer only OFF_TOPIC outside the agenda", () => {
    const [system] = buildCopilotMessages({
      history: [],
      dynamicContext: "2026-12-04",
      userMessage: "x",
    });
    expect(JSON.stringify(system?.content)).toMatch(/code.*OFF_TOPIC/s);
  });

  it.each([
    ["OFF_TOPIC", true],
    [" OFF_TOPIC\n", true],
    ["Claro, acá va un chiste", false],
  ])("reads the reply %j as off topic: %s", async (content, offTopic) => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          choices: [{ finish_reason: "stop", message: { content } }],
        }),
      ),
    );
    const selection = await createOpenAISelector(config)("x", "2026-12-04");
    expect(selection.offTopic ?? false).toBe(offTopic);
  });

  it("does not retry provider failures or log the response error body", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const fetchProvider = vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { error: { message: "private failure" } },
          { status: 500 },
        ),
      );
    vi.stubGlobal("fetch", fetchProvider);

    await expect(
      createOpenAISelector(config)("private prompt", "2026-12-04"),
    ).rejects.toThrow("Schedule model unavailable");
    expect(fetchProvider).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledOnce();
    expect(JSON.stringify(log.mock.calls)).not.toContain("private");
  });

  it.each([
    ["none", 2000],
    ["medium", 4_000],
  ] as const)(
    "caps the output at %s reasoning effort at %i tokens",
    async (reasoningEffort, cap) => {
      vi.spyOn(console, "info").mockImplementation(() => undefined);
      const fetchProvider = vi
        .fn()
        .mockResolvedValue(
          Response.json({ choices: [{ finish_reason: "stop", message: {} }] }),
        );
      vi.stubGlobal("fetch", fetchProvider);

      await createOpenAISelector({ ...config, reasoningEffort })(
        "Agenda",
        "2026-12-04",
      );

      const request = fetchProvider.mock.calls[0]?.[1] as { body: string };
      expect(JSON.parse(request.body)).toMatchObject({
        reasoning_effort: reasoningEffort,
        max_completion_tokens: cap,
      });
    },
  );

  it("caps the output at LLM_MAX_OUTPUT_TOKENS when it is set", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    const fetchProvider = vi
      .fn()
      .mockResolvedValue(
        Response.json({ choices: [{ finish_reason: "stop", message: {} }] }),
      );
    vi.stubGlobal("fetch", fetchProvider);

    await createOpenAISelector({ ...config, maxOutputTokens: 1_500 })(
      "Agenda",
      "2026-12-04",
    );

    const request = fetchProvider.mock.calls[0]?.[1] as { body: string };
    expect(JSON.parse(request.body)).toMatchObject({
      max_completion_tokens: 1_500,
    });
  });

  it("fails a reply cut at the output cap but keeps the tokens the provider billed", async () => {
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          choices: [{ finish_reason: "length", message: { content: "" } }],
          usage: {
            prompt_tokens: 1300,
            prompt_tokens_details: { cached_tokens: 1024 },
            completion_tokens: 4000,
          },
        }),
      ),
    );

    const error: unknown = await createOpenAISelector(config)(
      "Agenda",
      "2026-12-04",
    ).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ModelCallFailedError);
    expect(error).toMatchObject({
      message: "Schedule model unavailable",
      usage: {
        model: "configured-model",
        promptTokens: 1300,
        cachedPromptTokens: 1024,
        completionTokens: 4000,
      },
    });
  });

  it.each([6000, 6001])(
    "enforces the tool argument cap for %i characters",
    async (length) => {
      vi.spyOn(console, "info").mockImplementation(() => undefined);
      const call = {
        name: "propose_appointment",
        arguments: JSON.stringify({
          clientName: "Juan",
          date: "2026-11-02",
          time: "20:00",
        }).padEnd(length),
      };
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(
          Response.json({
            choices: [
              {
                finish_reason: "tool_calls",
                message: { tool_calls: [{ type: "function", function: call }] },
              },
            ],
          }),
        ),
      );

      const result = createOpenAISelector(config)("Agenda", "2026-12-04");
      if (length === 6000) {
        await expect(result).resolves.toMatchObject({ calls: [call] });
      } else {
        await expect(result).rejects.toThrow("Schedule model unavailable");
      }
    },
  );
});
