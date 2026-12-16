import { afterEach, describe, expect, it, vi } from "vitest";

import { ModelCallFailedError } from "../agenda-copilot";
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

// USD per million tokens, as configured by default.
const limits = {
  prices: { input: 0.1, cachedInput: 0.01, output: 0.5 },
  dailyCalls: 50,
  monthlyBudgetUsd: 20,
};

const CAP =
  "Ya usaste el asistente incluido en tu plan este mes. Se renueva el 1.° del mes que viene.";
const DAILY =
  "Llegaste al máximo de consultas al asistente por hoy. Mañana podés seguir.";

/** Usage rows in memory, so month and day windows are really applied. */
const usageRows = (rows: { at: string; costUsd: number }[]) => {
  const inRange = (from: Date, to: Date) =>
    rows.filter(({ at }) => new Date(at) >= from && new Date(at) < to);
  const sum = (from: Date, to: Date) =>
    inRange(from, to).reduce((total, row) => total + row.costUsd, 0);
  return {
    record: vi.fn().mockResolvedValue(undefined),
    resolve: vi.fn().mockResolvedValue(undefined),
    countCalls: vi.fn((_a: string, _p: string, from: Date, to: Date) =>
      Promise.resolve(inRange(from, to).length),
    ),
    costOf: vi.fn((_a: string, _p: string, from: Date, to: Date) =>
      Promise.resolve(sum(from, to)),
    ),
    totalCost: vi.fn((from: Date, to: Date) => Promise.resolve(sum(from, to))),
  };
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
      costOf: vi.fn().mockResolvedValue(0),
      totalCost: vi.fn().mockResolvedValue(0),
      resolve: vi.fn().mockResolvedValue(undefined),
    },
    limits: () => limits,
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
    const limits = vi.fn(() => {
      throw new Error("COPILOT_DAILY_CALLS: expected a number");
    });
    const { deps, ask } = build({ selector: () => undefined, limits });

    await expect(ask(caller, "agenda mañana")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    // A malformed limit cannot break anything while the copilot is off.
    expect(limits).not.toHaveBeenCalled();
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

  it("maps malformed spend limits to the generic unavailable error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const select = vi.fn();
    const { ask } = build({
      selector: () => select,
      limits: () => {
        throw new Error("COPILOT_DAILY_CALLS: expected a number");
      },
    });

    await expect(ask(caller, "agenda mañana")).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
    });
    expect(log).toHaveBeenCalledOnce();
    // Points at the limit settings, never at the value that failed.
    expect(log).toHaveBeenCalledWith(
      "Agenda copilot limits are malformed: check the COPILOT_* and LLM_PRICE_* settings",
    );
    expect(select).not.toHaveBeenCalled();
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

  it("turns the copilot off for everyone once the global monthly budget is spent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const select = vi.fn();
    const usage = usageRows([{ at: "2026-03-02T12:00:00Z", costUsd: 20 }]);
    const { deps, ask } = build({ selector: () => select, usage });

    await expect(ask(caller, "agenda mañana")).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message:
        "El asistente no está disponible por el momento. La agenda sigue funcionando.",
    });
    // The calendar month in Buenos Aires (UTC-3).
    expect(usage.totalCost).toHaveBeenCalledExactlyOnceWith(
      new Date("2026-03-01T03:00:00Z"),
      new Date("2026-04-01T03:00:00Z"),
    );
    expect(select).not.toHaveBeenCalled();
    expect(deps.rateLimit).toHaveBeenCalledOnce();
  });

  it("rate limits before reading the global budget, so a refused request costs no aggregate", async () => {
    const usage = usageRows([]);
    const { ask } = build({
      usage,
      rateLimit: vi.fn().mockRejectedValue({ code: "TOO_MANY_REQUESTS" }),
    });

    await expect(ask(caller, "agenda mañana")).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    expect(usage.totalCost).not.toHaveBeenCalled();
  });

  it("answers below the global budget", async () => {
    const usage = {
      ...usageRows([{ at: "2026-03-02T12:00:00Z", costUsd: 19.99 }]),
      // Spent by other professionals.
      costOf: vi.fn().mockResolvedValue(0),
    };
    const { ask } = build({ usage });

    await expect(ask(caller, "agenda mañana")).resolves.toMatchObject({
      kind: "schedule",
    });
  });

  it.each(["free", "basico", "pro"] as const)(
    "refuses a %s professional who spent the plan's monthly cost, before the model",
    async (plan) => {
      const select = vi.fn();
      const usage = usageRows([{ at: "2026-03-05T12:00:00Z", costUsd: 1 }]);
      const { ask } = build({ selector: () => select, usage });

      await expect(
        ask({ ...caller, plan }, "agenda mañana"),
      ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS", message: CAP });
      expect(usage.costOf).toHaveBeenCalledWith(
        "account-a",
        "professional-a",
        new Date("2026-03-01T03:00:00Z"),
        new Date("2026-04-01T03:00:00Z"),
      );
      expect(select).not.toHaveBeenCalled();
    },
  );

  it("caps a free professional at half a dollar, paid plans at one", async () => {
    const usage = usageRows([{ at: "2026-03-05T12:00:00Z", costUsd: 0.5 }]);
    const { ask } = build({ usage });

    await expect(
      ask({ ...caller, plan: "free" }, "agenda mañana"),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS", message: CAP });
    await expect(
      ask({ ...caller, plan: "basico" }, "agenda mañana"),
    ).resolves.toMatchObject({ kind: "schedule" });
  });

  it("lets a free professional past 15 calls while under the cost cap", async () => {
    const usage = usageRows(
      Array.from({ length: 40 }, (_, i) => ({
        at: `2026-03-0${1 + (i % 9)}T12:00:00Z`,
        costUsd: 0.001,
      })),
    );
    const { ask } = build({ usage });

    await expect(
      ask({ ...caller, plan: "free" }, "agenda mañana"),
    ).resolves.toMatchObject({ kind: "schedule" });
  });

  it("starts a new monthly cost on the 1st in Buenos Aires, not in UTC", async () => {
    const usage = usageRows([{ at: "2026-03-20T12:00:00Z", costUsd: 1 }]);
    // 23:30 of March 31st in Buenos Aires: still March.
    const march = build({ usage, now: () => new Date("2026-04-01T02:30:00Z") });
    await expect(march.ask(caller, "agenda mañana")).rejects.toMatchObject({
      message: CAP,
    });

    // 00:30 of April 1st in Buenos Aires.
    const april = build({ usage, now: () => new Date("2026-04-01T03:30:00Z") });
    await expect(april.ask(caller, "agenda mañana")).resolves.toMatchObject({
      kind: "schedule",
    });
  });

  it("refuses the 51st call of the day in Buenos Aires and allows the 50th", async () => {
    const select = vi.fn().mockResolvedValue({
      calls: [{ name: "get_schedule", arguments: '{"date":"2026-03-11"}' }],
    });
    // now is 20:30 of March 10th in Buenos Aires.
    const today = Array.from({ length: 50 }, () => ({
      at: "2026-03-10T12:00:00Z",
      costUsd: 0,
    }));
    const usage = usageRows([
      ...today,
      // The previous day in Buenos Aires, though March 10th in UTC.
      { at: "2026-03-10T02:59:00Z", costUsd: 0 },
    ]);
    const { ask } = build({ selector: () => select, usage });

    await expect(ask(caller, "agenda mañana")).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: DAILY,
    });
    expect(usage.countCalls).toHaveBeenCalledExactlyOnceWith(
      "account-a",
      "professional-a",
      new Date("2026-03-10T03:00:00Z"),
      new Date("2026-03-11T03:00:00Z"),
    );
    expect(select).not.toHaveBeenCalled();

    const underLimit = usageRows(today.slice(1));
    await expect(
      build({ selector: () => select, usage: underLimit }).ask(
        caller,
        "agenda mañana",
      ),
    ).resolves.toMatchObject({ kind: "schedule" });
  });

  it("follows the configured daily limit and global budget", async () => {
    const usage = usageRows([
      { at: "2026-03-10T12:00:00Z", costUsd: 3 },
      { at: "2026-03-10T13:00:00Z", costUsd: 0 },
    ]);
    const tight = { ...limits, dailyCalls: 2 };
    await expect(
      build({ usage, limits: () => tight }).ask(
        { ...caller, professionalId: "x" },
        "agenda",
      ),
    ).rejects.toMatchObject({ message: DAILY });

    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(
      build({ usage, limits: () => ({ ...limits, monthlyBudgetUsd: 3 }) }).ask(
        caller,
        "agenda",
      ),
    ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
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
      professionalId: caller.professionalId,
      tracked: true,
      ...usage,
      // (1300 - 1024) * 0.10 + 1024 * 0.01 + 18 * 0.50 per million.
      costUsd: expect.closeTo(0.00004684, 12),
      outcome: "clarify",
      // The instant the limits were checked against, not the insert time.
      createdAt: new Date("2026-03-10T23:30:00Z"),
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
      usage: { ...usageRows([]), record },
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
          ...usageRows([]),
          record: () => new Promise<void>(() => undefined),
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
        message:
          "No se pudo consultar el asistente. La agenda sigue disponible.",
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
      message: "No se pudo consultar el asistente. La agenda sigue disponible.",
    });
    expect(String(error)).not.toContain("not json");
    expect(deps.usage.record).toHaveBeenCalledExactlyOnceWith({
      id: expect.any(String),
      accountId: caller.accountId,
      professionalId: caller.professionalId,
      tracked: true,
      ...usage,
      costUsd: expect.closeTo(0.00004684, 12),
      outcome: "failed",
      createdAt: new Date("2026-03-10T23:30:00Z"),
    });
  });

  it("records a failed call the provider billed, such as a reply cut at the output cap", async () => {
    const { ask, deps } = build({
      selector: () =>
        vi.fn().mockRejectedValue(new ModelCallFailedError(usage)),
    });

    await expect(ask(caller, "agenda mañana")).rejects.toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: "No se pudo consultar el asistente. La agenda sigue disponible.",
    });
    expect(deps.usage.record).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        ...usage,
        costUsd: expect.closeTo(0.00004684, 12),
        outcome: "failed",
      }),
    );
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
