import { TRPCError } from "@trpc/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type * as RateLimitProcedure from "../../rate-limit/rate-limit.procedure";
import {
  callerAs,
  professionalContext,
} from "../../../testing/professional-caller";
import { createBookingRouter } from "../booking.router";

const mockService = vi.hoisted(() => ({
  day: vi.fn(),
  createBlock: vi.fn(),
  createAppointment: vi.fn(),
  cancel: vi.fn(),
  markAttendance: vi.fn(),
  attendanceStats: vi.fn(),
  incomeSummary: vi.fn(),
  reminderList: vi.fn(),
  markReminderSent: vi.fn(),
  clients: vi.fn(),
}));
const mockAccountRepo = vi.hoisted(() => ({
  findContextByClerkUserId: vi.fn(),
}));
const listActiveServicesWithUses = vi.hoisted(() => vi.fn());
const checkUserRateLimit = vi.hoisted(() => vi.fn());
const recordCopilotUsage = vi.hoisted(() => vi.fn());
const resolveCopilotUsage = vi.hoisted(() => vi.fn());
// The copilot builds its provider client once, and the SDK keeps the first fetch it sees:
// every test shares this one function and sets a fresh reply per call (a Response body reads once).
const providerFetch = vi.hoisted(() => vi.fn());

const uuid = "123e4567-e89b-42d3-a456-426614174000";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../../account/account.repository", () => ({
  createAccountRepository: vi.fn(() => mockAccountRepo),
}));
vi.mock("../booking.repository", () => ({
  createBookingRepository: vi.fn(() => ({
    findAccount: vi.fn().mockResolvedValue({
      timezone: "America/Argentina/Buenos_Aires",
    }),
    listActiveServicesWithUses,
  })),
}));
vi.mock("../../rate-limit/rate-limit.procedure", async (importOriginal) => ({
  ...(await importOriginal<typeof RateLimitProcedure>()),
  checkUserRateLimit,
}));
vi.mock("../booking.service", () => ({
  createBookingService: vi.fn(() => mockService),
}));
vi.mock("../agenda-copilot-usage.repository", () => ({
  createAgendaCopilotUsageRepository: vi.fn(() => ({
    record: recordCopilotUsage,
    countCalls: () => Promise.resolve(0),
    costOf: () => Promise.resolve(0),
    totalCost: () => Promise.resolve(0),
    resolve: resolveCopilotUsage,
  })),
}));

const as = callerAs("booking", createBookingRouter());

const stubCopilot = (flag: "true" | "false") => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("AGENDA_COPILOT_ENABLED", flag);
  vi.stubEnv("LLM_API_KEY", "synthetic-key");
  vi.stubEnv("LLM_BASE_URL", "https://api.openai.com/v1");
  vi.stubEnv("LLM_MODEL", "configured-model");
  vi.stubEnv("DEMO_CLERK_USER_ID", "demo");
};

const providerReply = (args: string, name = "get_schedule") =>
  Response.json({
    usage: {
      prompt_tokens: 1300,
      prompt_tokens_details: { cached_tokens: 1024 },
      completion_tokens: 18,
      total_tokens: 1318,
    },
    choices: [
      {
        finish_reason: "tool_calls",
        message: {
          tool_calls: [
            {
              type: "function",
              function: { name, arguments: args },
            },
          ],
        },
      },
    ],
  });

describe("agenda copilot procedure", () => {
  beforeEach(() => vi.clearAllMocks());

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is not found while the copilot is off and never reaches the provider", async () => {
    stubCopilot("false");
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(
      professionalContext,
    );
    const fetchProvider = vi.fn();
    vi.stubGlobal("fetch", fetchProvider);

    await expect(
      as("user_2").askSchedule({ prompt: "¿Mi agenda mañana?" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(fetchProvider).not.toHaveBeenCalled();
    expect(recordCopilotUsage).not.toHaveBeenCalled();
  });

  it("blocks a suspended account before the model, rate limit or usage record", async () => {
    stubCopilot("true");
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue({
      ...professionalContext,
      account: {
        ...professionalContext.account,
        accessStatus: "suspended",
        accessUntil: new Date(Date.now() - 30 * 86_400_000),
      },
    });
    vi.stubGlobal("fetch", providerFetch);

    await expect(
      as("user_2").askSchedule({ prompt: "¿Mi agenda mañana?" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(providerFetch).not.toHaveBeenCalled();
    expect(checkUserRateLimit).not.toHaveBeenCalled();
    expect(recordCopilotUsage).not.toHaveBeenCalled();
  });

  it("bounds a production request and reads and meters only the resolved tenant", async () => {
    stubCopilot("true");
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue({
      ...professionalContext,
      account: { ...professionalContext.account, id: "account-two" },
      professional: { id: "professional-two" },
    });
    mockService.day.mockResolvedValue({ bookings: [] });
    const fetchProvider = providerFetch.mockImplementation(() =>
      Promise.resolve(providerReply('{"date":"2026-11-02"}')),
    );
    vi.stubGlobal("fetch", fetchProvider);

    await expect(
      as("demo").askSchedule({ prompt: "¿Mi agenda mañana?" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      as("user_2").askSchedule({
        prompt: "¿Mi agenda mañana?",
        accountId: "account-one",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    // A day log of up to 20 clients fits in 500 characters.
    await expect(
      as("user_2").askSchedule({ prompt: "a".repeat(501) }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(fetchProvider).not.toHaveBeenCalled();
    expect(recordCopilotUsage).not.toHaveBeenCalled();

    await expect(
      as("user_2").askSchedule({
        prompt: "¿Mi agenda mañana?".padEnd(500, "."),
      }),
    ).resolves.toMatchObject({ kind: "schedule", bookings: [] });
    expect(mockService.day).toHaveBeenLastCalledWith(
      "account-two",
      "professional-two",
      "2026-11-02",
    );
    expect(listActiveServicesWithUses).not.toHaveBeenCalled();
    expect(fetchProvider).toHaveBeenCalledOnce();
    expect(fetchProvider).toHaveBeenCalledWith(
      "https://api.openai.com/v1/chat/completions",
      expect.objectContaining({
        body: expect.stringContaining('"store":false'),
        signal: expect.any(AbortSignal),
      }),
    );
    expect(checkUserRateLimit).toHaveBeenCalledWith(
      expect.objectContaining({ name: "agendaCopilot" }),
      "user_2",
    );
    expect(recordCopilotUsage).toHaveBeenCalledExactlyOnceWith({
      id: expect.any(String),
      accountId: "account-two",
      model: "configured-model",
      promptTokens: 1300,
      cachedPromptTokens: 1024,
      completionTokens: 18,
      professionalId: expect.any(String),
      // Default prices: (1300 - 1024) * 0.10 + 1024 * 0.01 + 18 * 0.50 per million.
      costUsd: expect.closeTo(0.00004684, 12),
      outcome: "schedule",
      tracked: true,
      createdAt: expect.any(Date),
    });
  });

  it("wires proposals to the service query for the resolved tenant without writing", async () => {
    stubCopilot("true");
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue({
      ...professionalContext,
      account: { ...professionalContext.account, id: "account-two" },
      professional: { id: "professional-two" },
    });
    listActiveServicesWithUses.mockResolvedValue([
      { id: uuid, name: "Corte", durationMin: 30, price: 8000, uses: 1 },
    ]);
    providerFetch.mockImplementation(() =>
      Promise.resolve(
        providerReply(
          '{"clientName":"Juan","date":"2026-11-02","time":"20:00","serviceName":null}',
          "propose_appointment",
        ),
      ),
    );
    vi.stubGlobal("fetch", providerFetch);

    await expect(
      as("user_2").askSchedule({ prompt: "Agendame a Juan el 2/11 a las 20" }),
    ).resolves.toMatchObject({
      kind: "proposal",
      proposal: { clientName: "Juan", serviceId: uuid },
    });
    expect(listActiveServicesWithUses).toHaveBeenCalledExactlyOnceWith(
      "account-two",
      "professional-two",
    );
    expect(mockService.day).not.toHaveBeenCalled();
    expect(mockService.createAppointment).not.toHaveBeenCalled();
  });

  it("wires a day log to the resolved tenant's services without writing", async () => {
    stubCopilot("true");
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue({
      ...professionalContext,
      account: { ...professionalContext.account, id: "account-two" },
      professional: { id: "professional-two" },
    });
    listActiveServicesWithUses.mockResolvedValue([
      { id: uuid, name: "Corte", durationMin: 30, price: 8000, uses: 1 },
    ]);
    providerFetch.mockImplementation(() =>
      Promise.resolve(
        providerReply(
          '{"date":"2026-11-02","entries":[{"clientName":"Juan","time":"10:00","serviceName":null},{"clientName":"Pedro","time":"11:00","serviceName":null}]}',
          "propose_day_log",
        ),
      ),
    );
    vi.stubGlobal("fetch", providerFetch);

    await expect(
      as("user_2").askSchedule({
        prompt: "El 2/11 hice a Juan a las 10 y a Pedro a las 11",
      }),
    ).resolves.toMatchObject({
      kind: "day_log",
      rows: [
        { clientName: "Juan", time: "10:00", serviceId: uuid },
        { clientName: "Pedro", time: "11:00", serviceId: uuid },
      ],
    });
    expect(listActiveServicesWithUses).toHaveBeenCalledExactlyOnceWith(
      "account-two",
      "professional-two",
    );
    expect(mockService.createAppointment).not.toHaveBeenCalled();
  });

  it("hides the provider failure behind a generic unavailable error", async () => {
    stubCopilot("true");
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(
      professionalContext,
    );
    providerFetch.mockRejectedValue(new Error("secret provider detail"));
    vi.stubGlobal("fetch", providerFetch);

    const error: unknown = await as("user_2")
      .askSchedule({ prompt: "¿Mi agenda mañana?" })
      .catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: "SERVICE_UNAVAILABLE",
      message: "No se pudo consultar el asistente. La agenda sigue disponible.",
    });
    expect(String(error)).not.toContain("secret provider detail");
    expect(recordCopilotUsage).not.toHaveBeenCalled();
  });
});

describe("copilot answer resolution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("DEMO_CLERK_USER_ID", "demo");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("resolves the card within the account from the session", async () => {
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue({
      ...professionalContext,
      account: { ...professionalContext.account, id: "account-two" },
    });

    await as("user_2").resolveCopilotAnswer({
      usageId: uuid,
      resolution: "replaced",
    });

    expect(resolveCopilotUsage).toHaveBeenCalledExactlyOnceWith(
      "account-two",
      uuid,
      "replaced",
    );
  });

  it("refuses an unknown resolution, a malformed id and the demo user", async () => {
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(
      professionalContext,
    );

    await expect(
      as("user_2").resolveCopilotAnswer({
        usageId: uuid,
        resolution: "abandoned" as "cancelled",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      as("user_2").resolveCopilotAnswer({
        usageId: "not-a-uuid",
        resolution: "cancelled",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      as("demo").resolveCopilotAnswer({
        usageId: uuid,
        resolution: "cancelled",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(resolveCopilotUsage).not.toHaveBeenCalled();
  });
});

describe("booking router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(
      professionalContext,
    );
  });

  it("delegates with the ids from context, never from input", async () => {
    const caller = as("user_1");
    const startsAt = new Date("2026-11-09T13:00:00Z");
    const endsAt = new Date("2026-11-09T14:00:00Z");

    await caller.day({ date: "2026-11-09" });
    await caller.createBlock({
      startsAt,
      endsAt,
      note: "Banco",
      accountId: "evil",
      professionalId: "evil",
    });
    await caller.createAppointment({
      serviceId: uuid,
      startsAt,
      clientName: "Juan",
      historical: false,
      professionalId: "evil",
    });
    await caller.cancel({ id: uuid, reason: " Cambio\n de horario " });
    await caller.markAttendance({
      id: uuid,
      status: "no_show",
      professionalId: "evil",
    });
    await caller.attendanceStats({ from: "2026-11-01", to: "2026-12-01" });
    await caller.incomeSummary({ from: "2026-11-01", to: "2026-12-01" });
    await caller.reminderList();
    await caller.markReminderSent({ id: uuid, professionalId: "evil" });
    await caller.clients();

    expect(mockService.day).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "2026-11-09",
      "user_1",
    );
    expect(mockService.createBlock).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "user_1",
      { startsAt, endsAt, note: "Banco" },
    );
    expect(mockService.createAppointment).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "user_1",
      { serviceId: uuid, startsAt, clientName: "Juan", historical: false },
    );
    expect(mockService.cancel).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
      "Cambio de horario",
      "user_1",
    );
    expect(mockService.markAttendance).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
      "no_show",
    );
    expect(mockService.attendanceStats).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "2026-11-01",
      "2026-12-01",
    );
    expect(mockService.incomeSummary).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "2026-11-01",
      "2026-12-01",
    );
    expect(mockService.reminderList).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "user_1",
    );
    expect(mockService.markReminderSent).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
    );
    expect(mockService.clients).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "user_1",
    );
  });

  it("rejects an attendance other than completed or no_show", async () => {
    await expect(
      as("user_1").markAttendance({ id: uuid, status: "cancelled" as never }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.markAttendance).not.toHaveBeenCalled();
  });

  it("rejects a reminder id that is not a uuid", async () => {
    await expect(
      as("user_1").markReminderSent({ id: "nope" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.markReminderSent).not.toHaveBeenCalled();
  });

  it("rejects invalid input before reaching the service", async () => {
    await expect(
      as("user_1").day({ date: "2026-02-30" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      as("user_1").createBlock({
        startsAt: new Date("2026-11-09T14:00:00Z"),
        endsAt: new Date("2026-11-09T13:00:00Z"),
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.day).not.toHaveBeenCalled();
    expect(mockService.createBlock).not.toHaveBeenCalled();
  });

  it("rejects unauthenticated callers", async () => {
    await expect(as(null).day({ date: "2026-11-09" })).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });

  it("refuses anonymous historical creation and ignores forged historical owner ids", async () => {
    const startsAt = new Date(Date.now() - 365 * 86_400_000);
    const input = {
      serviceId: uuid,
      startsAt,
      clientName: "Juan",
      accountId: "foreign",
      professionalId: "foreign",
    };
    await expect(as(null).createAppointment(input)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(mockService.createAppointment).not.toHaveBeenCalled();
    await as("user_1").createAppointment(input);
    expect(mockService.createAppointment).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "user_1",
      { serviceId: uuid, startsAt, clientName: "Juan" },
    );
  });

  it("rejects callers that have not onboarded", async () => {
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(null);

    await expect(as("user_1").cancel({ id: uuid })).rejects.toMatchObject({
      code: "PRECONDITION_FAILED",
    });
    expect(mockService.cancel).not.toHaveBeenCalled();
  });

  it("returns the service's elapsed-hold cancellation message to the professional", async () => {
    const message = "La reserva venció y ya no se puede cancelar.";
    mockService.cancel.mockRejectedValueOnce(
      new TRPCError({ code: "BAD_REQUEST", message }),
    );
    await expect(as("user_1").cancel({ id: uuid })).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message,
    });
    expect(mockService.cancel).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
      undefined,
      "user_1",
    );
  });

  it("keeps an expired account read-only but lets it cancel a booking", async () => {
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue({
      ...professionalContext,
      account: {
        ...professionalContext.account,
        accessStatus: "suspended",
      },
    });
    const caller = as("user_1");

    await expect(
      caller.createBlock({
        startsAt: new Date("2026-11-09T13:00:00Z"),
        endsAt: new Date("2026-11-09T14:00:00Z"),
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mockService.createBlock).not.toHaveBeenCalled();

    await caller.cancel({ id: uuid });
    expect(mockService.cancel).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
      undefined,
      "user_1",
    );

    await caller.day({ date: "2026-11-09" });
    expect(mockService.day).toHaveBeenCalled();
  });
});
