import { afterEach, describe, expect, it, vi } from "vitest";

import {
  configuredAgendaSelector,
  copilotLimits,
  isAgendaCopilotEnabled,
  traceSecret,
} from "../agenda-copilot-config";

describe("agenda copilot availability", () => {
  it.each([
    { name: "local development", env: { NODE_ENV: "development" } },
    { name: "test", env: { NODE_ENV: "test" } },
    { name: "production", env: { NODE_ENV: "production" } },
    {
      name: "Vercel production",
      env: { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "production" },
    },
    {
      name: "Vercel preview",
      env: { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "preview" },
    },
  ])("is controlled only by the flag in $name", ({ env }) => {
    expect(isAgendaCopilotEnabled(env)).toBe(false);
    expect(
      isAgendaCopilotEnabled({ ...env, AGENDA_COPILOT_ENABLED: "false" }),
    ).toBe(false);
    expect(
      isAgendaCopilotEnabled({ ...env, AGENDA_COPILOT_ENABLED: "true" }),
    ).toBe(true);
  });
});

describe("configured selector", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is undefined while the copilot is off, even without LLM settings", () => {
    vi.stubEnv("AGENDA_COPILOT_ENABLED", "false");
    expect(configuredAgendaSelector()).toBeUndefined();
  });

  it("fails loudly when the copilot is on but the key is missing", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("AGENDA_COPILOT_ENABLED", "true");
    vi.stubEnv("LLM_API_KEY", "");
    expect(() => configuredAgendaSelector()).toThrow("LLM_API_KEY");
  });
});

describe("copilot trace secret", () => {
  it("turns traces on only with a non-blank secret", () => {
    expect(traceSecret({})).toBeUndefined();
    expect(traceSecret({ COPILOT_TRACE_SECRET: "  " })).toBeUndefined();
    expect(traceSecret({ COPILOT_TRACE_SECRET: "a-secret" })).toBe("a-secret");
  });
});

describe("copilot limits", () => {
  it("defaults to the launch prices, 50 calls a day and 20 USD a month", () => {
    expect(copilotLimits({})).toEqual({
      prices: { input: 0.1, cachedInput: 0.01, output: 0.5 },
      dailyCalls: 50,
      monthlyBudgetUsd: 20,
    });
    // A blank dashboard entry counts as not set.
    expect(copilotLimits({ COPILOT_DAILY_CALLS: "" }).dailyCalls).toBe(50);
  });

  it("reads every value from the environment", () => {
    expect(
      copilotLimits({
        LLM_PRICE_INPUT_PER_MTOK: "0.2",
        LLM_PRICE_CACHED_INPUT_PER_MTOK: "0.02",
        LLM_PRICE_OUTPUT_PER_MTOK: "0.8",
        COPILOT_DAILY_CALLS: "10",
        COPILOT_MONTHLY_BUDGET_USD: "5.5",
      }),
    ).toEqual({
      prices: { input: 0.2, cachedInput: 0.02, output: 0.8 },
      dailyCalls: 10,
      monthlyBudgetUsd: 5.5,
    });
  });

  it.each([
    { COPILOT_DAILY_CALLS: "1.5" },
    { COPILOT_DAILY_CALLS: "-1" },
    { COPILOT_MONTHLY_BUDGET_USD: "veinte" },
    { LLM_PRICE_OUTPUT_PER_MTOK: "-0.5" },
  ])("refuses an invalid value: %o", (env) => {
    expect(() => copilotLimits(env)).toThrow();
  });
});
