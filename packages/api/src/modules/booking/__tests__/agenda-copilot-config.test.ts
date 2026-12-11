import { afterEach, describe, expect, it, vi } from "vitest";

import {
  configuredAgendaSelector,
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
