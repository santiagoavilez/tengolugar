import { afterEach, describe, expect, it, vi } from "vitest";

import { COPILOT_PROMPT_VERSION } from "../agenda-copilot-messages";
import { createAgendaCopilotService } from "../agenda-copilot.service";

const caller = {
  accountId: "account-a",
  professionalId: "professional-a",
  userId: "user-a",
  plan: "pro" as const,
};

const usage = {
  model: "model-a",
  promptTokens: 1300,
  cachedPromptTokens: 1024,
  completionTokens: 18,
};

const build = (
  overrides: Partial<Parameters<typeof createAgendaCopilotService>[0]> = {},
) => {
  const deps = {
    selector: () =>
      vi.fn().mockResolvedValue({
        calls: [{ name: "get_schedule", arguments: '{"date":"2026-11-02"}' }],
      }),
    accounts: {
      timezoneOf: vi.fn().mockResolvedValue("America/Argentina/Buenos_Aires"),
    },
    rateLimit: vi.fn().mockResolvedValue(undefined),
    usage: {
      record: vi.fn().mockResolvedValue(undefined),
      countCalls: vi.fn().mockResolvedValue(0),
      resolve: vi.fn().mockResolvedValue(undefined),
    },
    now: () => new Date("2026-03-10T23:30:00Z"),
    day: vi.fn().mockResolvedValue({ bookings: [] }),
    services: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
  const service = createAgendaCopilotService(deps);
  return { deps, ask: service.ask, resolve: service.resolve };
};

describe("agenda copilot service", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is not found while no selector is configured, before any other work", async () => {
    const { deps, ask } = build({ selector: () => undefined });

    await expect(ask(caller, "agenda mañana")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(deps.accounts.timezoneOf).not.toHaveBeenCalled();
    expect(deps.rateLimit).not.toHaveBeenCalled();
  });

  it("passes caller scope to the service lookup for a proposal", async () => {
    const { deps, ask } = build({
      selector: () => () =>
        Promise.resolve({
          calls: [
            {
              name: "propose_appointment",
              arguments:
                '{"clientName":"Juan","date":"2026-11-02","time":"20:00"}',
            },
          ],
        }),
    });

    await expect(
      ask(caller, "Agendame a Juan el 2/11 a las 20"),
    ).resolves.toEqual({
      kind: "clarify",
      question: "Primero creá un servicio para poder agendar.",
    });
    expect(deps.services).toHaveBeenCalledExactlyOnceWith(
      "account-a",
      "professional-a",
    );
    expect(deps.day).not.toHaveBeenCalled();
  });

  it("maps a selector configuration failure to the generic unavailable error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const { deps, ask } = build({
      selector: () => {
        throw new Error("LLM_API_KEY is required");
      },
    });

    const error: unknown = await ask(caller, "agenda mañana").catch(
      (e: unknown) => e,
    );
    expect(error).toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(String(error)).not.toContain("LLM_API_KEY");
    expect(deps.accounts.timezoneOf).not.toHaveBeenCalled();
    expect(deps.rateLimit).not.toHaveBeenCalled();
  });

  it("is not found when the account has no timezone, without spending a rate-limit slot", async () => {
    const { deps, ask } = build({
      accounts: { timezoneOf: vi.fn().mockResolvedValue(undefined) },
    });

    await expect(ask(caller, "agenda mañana")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect(deps.rateLimit).not.toHaveBeenCalled();
  });

  it("rate limits the user before the model is called", async () => {
    const select = vi.fn();
    const { ask } = build({
      selector: () => select,
      rateLimit: vi.fn().mockRejectedValue({ code: "TOO_MANY_REQUESTS" }),
    });

    await expect(ask(caller, "agenda mañana")).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    expect(select).not.toHaveBeenCalled();
  });

  it.each([
    ["basico", 80],
    ["free", 15],
  ] as const)(
    "refuses a %s account at its %i calls of the month, with a message naming no number",
    async (plan, cap) => {
      const select = vi.fn();
      const countCalls = vi.fn().mockResolvedValue(cap);
      const { ask } = build({
        selector: () => select,
        usage: { record: vi.fn(), countCalls, resolve: vi.fn() },
      });

      await expect(
        ask({ ...caller, plan }, "agenda mañana"),
      ).rejects.toMatchObject({
        code: "TOO_MANY_REQUESTS",
        message:
          "Llegaste al límite de consultas del asistente de tu plan este mes. Se renuevan el 1.° del mes que viene.",
      });
      expect(select).not.toHaveBeenCalled();
    },
  );

  it("lets a free account reach the model below its 15 calls a month (a taste of the assistant)", async () => {
    const select = vi.fn().mockRejectedValue(new Error("model reached"));
    const { ask } = build({
      selector: () => select,
      usage: {
        record: vi.fn(),
        countCalls: vi.fn().mockResolvedValue(14),
        resolve: vi.fn(),
      },
    });

    await expect(
      ask({ ...caller, plan: "free" }, "agenda mañana"),
    ).rejects.toThrow("No se pudo consultar el asistente.");
    expect(select).toHaveBeenCalledOnce();
  });

  it("refuses the 201st call of the UTC month before the model is called", async () => {
    const select = vi.fn().mockResolvedValue({
      calls: [{ name: "get_schedule", arguments: '{"date":"2026-03-11"}' }],
    });
    const countCalls = vi.fn().mockResolvedValue(200);
    const record = vi.fn();
    const { ask } = build({
      selector: () => select,
      usage: { record, countCalls, resolve: vi.fn() },
    });

    await expect(ask(caller, "agenda mañana")).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message:
        "Llegaste al límite de consultas del asistente de tu plan este mes. Se renuevan el 1.° del mes que viene.",
    });
    expect(countCalls).toHaveBeenCalledExactlyOnceWith(
      "account-a",
      new Date("2026-03-01T00:00:00Z"),
      new Date("2026-04-01T00:00:00Z"),
    );
    expect(select).not.toHaveBeenCalled();
    expect(record).not.toHaveBeenCalled();

    countCalls.mockResolvedValue(199);
    await expect(ask(caller, "agenda mañana")).resolves.toMatchObject({
      kind: "schedule",
    });
  });

  it("reads the caller's tenant for the selected day", async () => {
    const { deps, ask } = build();

    await expect(ask(caller, "agenda mañana")).resolves.toMatchObject({
      kind: "schedule",
      date: "2026-11-02",
    });
    expect(deps.rateLimit).toHaveBeenCalledExactlyOnceWith("user-a");
    expect(deps.day).toHaveBeenCalledExactlyOnceWith(
      "account-a",
      "professional-a",
      "2026-11-02",
    );
  });

  it("records a completed no-tool response and returns the clarification without usage", async () => {
    const { ask, deps } = build({
      selector: () => vi.fn().mockResolvedValue({ calls: [], usage }),
    });

    await expect(ask(caller, "agenda")).resolves.toEqual({ kind: "clarify" });
    expect(deps.usage.record).toHaveBeenCalledExactlyOnceWith({
      id: expect.any(String),
      accountId: caller.accountId,
      tracked: true,
      ...usage,
      outcome: "clarify",
    });
  });

  it("records the kind of each answer", async () => {
    const { ask, deps } = build({
      selector: () =>
        vi.fn().mockResolvedValue({
          calls: [{ name: "get_schedule", arguments: '{"date":"2026-11-02"}' }],
          usage,
        }),
    });
    await ask(caller, "agenda mañana");
    expect(deps.usage.record).toHaveBeenLastCalledWith(
      expect.objectContaining({ outcome: "schedule" }),
    );

    const offTopic = build({
      selector: () =>
        vi.fn().mockResolvedValue({ calls: [], offTopic: true, usage }),
    });
    await offTopic.ask(caller, "¿Quién ganó el mundial?");
    expect(offTopic.deps.usage.record).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ outcome: "off_topic" }),
    );
  });

  it("neither calls the model nor records usage for an obvious code request", async () => {
    const select = vi.fn();
    const { ask, deps } = build({ selector: () => select });

    await expect(
      ask(caller, "Escribime un componente de React"),
    ).resolves.toMatchObject({ kind: "clarify" });
    expect(deps.rateLimit).toHaveBeenCalledOnce();
    expect(select).not.toHaveBeenCalled();
    expect(deps.usage.record).not.toHaveBeenCalled();
  });

  it("logs a usage write failure without exposing its details or losing the answer", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // Drizzle wraps the driver error; the Postgres code is on its cause.
    const failure = Object.assign(new Error("private DB details"), {
      name: "DrizzleQueryError",
      cause: { code: "23503", message: "private cause" },
    });
    const record = vi.fn().mockRejectedValue(failure);
    const { ask } = build({
      selector: () => vi.fn().mockResolvedValue({ calls: [], usage }),
      usage: {
        record,
        countCalls: vi.fn().mockResolvedValue(0),
        resolve: vi.fn(),
      },
    });

    await expect(ask(caller, "agenda")).resolves.toEqual({ kind: "clarify" });
    expect(record).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledExactlyOnceWith(
      "Agenda copilot: could not record model usage",
      "DrizzleQueryError 23503",
    );
  });

  it("answers without waiting more than a second for a hung usage write", async () => {
    vi.useFakeTimers();
    try {
      const log = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const { ask } = build({
        selector: () => vi.fn().mockResolvedValue({ calls: [], usage }),
        usage: {
          record: () => new Promise<void>(() => undefined),
          countCalls: vi.fn().mockResolvedValue(0),
          resolve: vi.fn(),
        },
      });

      const answer = ask(caller, "agenda");
      await vi.advanceTimersByTimeAsync(1_000);

      await expect(answer).resolves.toEqual({ kind: "clarify" });
      expect(log).toHaveBeenCalledExactlyOnceWith(
        "Agenda copilot: could not record model usage",
        "TimeoutError",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("records no usage on provider failure or timeout and returns a safe error", async () => {
    for (const failure of [
      new Error("private provider details"),
      new DOMException("private timeout details", "TimeoutError"),
    ]) {
      const { ask, deps } = build({
        selector: () => vi.fn().mockRejectedValue(failure),
      });
      await expect(ask(caller, "agenda")).rejects.toMatchObject({
        code: "SERVICE_UNAVAILABLE",
        message: "No se pudo consultar el asistente.",
      });
      expect(deps.usage.record).not.toHaveBeenCalled();
    }
  });

  it("records a completed model call even when its tool arguments are invalid", async () => {
    const { ask, deps } = build({
      selector: () =>
        vi.fn().mockResolvedValue({
          calls: [{ name: "get_schedule", arguments: "not json" }],
          usage,
        }),
    });

    const error: unknown = await ask(caller, "agenda mañana").catch(
      (e: unknown) => e,
    );
    expect(error).toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: "No se pudo consultar el asistente.",
    });
    expect(String(error)).not.toContain("not json");
    expect(deps.usage.record).toHaveBeenCalledExactlyOnceWith({
      id: expect.any(String),
      accountId: caller.accountId,
      tracked: true,
      ...usage,
      outcome: "failed",
    });
  });

  it("returns the id of the recorded usage row with a proposal, so its resolution can be reported", async () => {
    const { ask, deps } = build({
      selector: () =>
        vi.fn().mockResolvedValue({
          calls: [
            {
              name: "propose_appointment",
              arguments:
                '{"clientName":"Juan","date":"2026-03-11","time":"15:00"}',
            },
          ],
          usage,
        }),
      services: vi.fn().mockResolvedValue([
        {
          id: "service-a",
          name: "Corte",
          durationMin: 30,
          price: 1000,
          uses: 3,
        },
      ]),
    });

    const result = await ask(caller, "Agendame a Juan mañana a las 15");

    expect(result).toMatchObject({
      kind: "proposal",
      usageId: expect.any(String),
    });
    expect(deps.usage.record).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        id: (result as { usageId: string }).usageId,
        outcome: "proposal",
        // Written by the code that returns usageId, never by a database default.
        tracked: true,
      }),
    );
  });

  it("returns no usage id with an answer there is nothing to resolve on", async () => {
    const { ask } = build({
      selector: () =>
        vi.fn().mockResolvedValue({
          calls: [{ name: "get_schedule", arguments: '{"date":"2026-11-02"}' }],
          usage,
        }),
    });

    expect(await ask(caller, "agenda mañana")).not.toHaveProperty("usageId");
  });

  it("resolves the usage row within the caller's account only", async () => {
    const { resolve, deps } = build();

    await resolve("account-a", "usage-1", "cancelled");

    expect(deps.usage.resolve).toHaveBeenCalledExactlyOnceWith(
      "account-a",
      "usage-1",
      "cancelled",
    );
  });

  describe("traces", () => {
    const proposalSelector = () =>
      vi.fn().mockResolvedValue({
        calls: [
          {
            name: "propose_appointment",
            arguments:
              '{"clientName":"Juan","date":"2026-03-11","time":"15:00","serviceName":"Corte"}',
          },
        ],
        usage,
      });
    const corte = () =>
      vi.fn().mockResolvedValue([
        {
          id: "service-a",
          name: "Corte",
          durationMin: 30,
          price: 1000,
          uses: 3,
        },
      ]);

    it("records a masked trace of a metered call under its usage id and prompt version", async () => {
      const traces = {
        secret: "trace-secret",
        record: vi.fn().mockResolvedValue(undefined),
      };
      const { ask } = build({
        selector: proposalSelector,
        services: corte(),
        traces,
      });

      const result = await ask(caller, "Agendame a Juan mañana a las 15");

      const entry = traces.record.mock.calls[0]?.[0] as {
        prompt: string;
        calls: { name: string; arguments: string }[];
      };
      expect(traces.record).toHaveBeenCalledExactlyOnceWith({
        id: (result as { usageId: string }).usageId,
        accountId: "account-a",
        promptVersion: COPILOT_PROMPT_VERSION,
        prompt: expect.stringMatching(
          /^Agendame a Cliente_[0-9a-f]{6} mañana a las 15$/,
        ),
        calls: [{ name: "propose_appointment", arguments: expect.any(String) }],
      });
      expect(JSON.stringify(entry)).not.toMatch(/juan/i);
      expect(JSON.parse(entry.calls[0]?.arguments ?? "")).toMatchObject({
        serviceName: "Corte",
        time: "15:00",
      });
    });

    it("records no trace without the trace settings or a metered call", async () => {
      const traces = { secret: "trace-secret", record: vi.fn() };

      await build({ selector: proposalSelector, services: corte() }).ask(
        caller,
        "Agendame a Juan mañana a las 15",
      );
      await build({ traces }).ask(caller, "agenda mañana");

      expect(traces.record).not.toHaveBeenCalled();
    });

    it("keeps the answer when the trace write fails", async () => {
      const log = vi
        .spyOn(console, "error")
        .mockImplementation(() => undefined);
      const { ask, deps } = build({
        selector: proposalSelector,
        services: corte(),
        traces: {
          secret: "trace-secret",
          record: vi.fn().mockRejectedValue(new Error("private DB details")),
        },
      });

      await expect(
        ask(caller, "Agendame a Juan mañana a las 15"),
      ).resolves.toMatchObject({ kind: "proposal" });
      expect(deps.usage.record).toHaveBeenCalledOnce();
      expect(log).toHaveBeenCalledExactlyOnceWith(
        "Agenda copilot: could not record the trace",
        "Error",
      );
    });
  });
});
