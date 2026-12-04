import { afterEach, describe, expect, it, vi } from "vitest";

import {
  configuredAgendaSelector,
  isAgendaCopilotEnabled,
} from "../agenda-copilot-config";

const DEV = { NODE_ENV: "development", AGENDA_COPILOT_ENABLED: "true" };

describe("agenda copilot availability", () => {
  it("is on only for a local development process with the flag set", () => {
    expect(isAgendaCopilotEnabled(DEV)).toBe(true);
  });

  it.each([
    { name: "the flag is unset", vars: { AGENDA_COPILOT_ENABLED: undefined } },
    { name: "the flag is false", vars: { AGENDA_COPILOT_ENABLED: "false" } },
    { name: "in production", vars: { NODE_ENV: "production" } },
    { name: "in test", vars: { NODE_ENV: "test" } },
    { name: "on Vercel", vars: { VERCEL: "1" } },
    { name: "in a Vercel environment", vars: { VERCEL_ENV: "preview" } },
    { name: "in CI", vars: { CI: "1" } },
  ])("is off when $name", ({ vars }) => {
    expect(isAgendaCopilotEnabled({ ...DEV, ...vars })).toBe(false);
  });
});

describe("configured selector", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is undefined while the preview is off, even without LLM settings", () => {
    vi.stubEnv("AGENDA_COPILOT_ENABLED", "false");
    expect(configuredAgendaSelector()).toBeUndefined();
  });

  it("fails loudly when the preview is on but the key is missing", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("CI", "");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("VERCEL_ENV", "");
    vi.stubEnv("AGENDA_COPILOT_ENABLED", "true");
    vi.stubEnv("LLM_API_KEY", "");
    expect(() => configuredAgendaSelector()).toThrow("LLM_API_KEY");
  });
});
