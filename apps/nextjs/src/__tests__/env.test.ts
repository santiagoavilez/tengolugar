// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { select, createOpenAISelector } = vi.hoisted(() => {
  const select = vi.fn();
  return { select, createOpenAISelector: vi.fn(() => select) };
});

vi.mock("server-only", () => ({}));
vi.mock("@acme/api", () => ({ createOpenAISelector }));

// The minimum a deploy always needs; each test adds or removes the rest.
const BASE = {
  CI: "",
  npm_lifecycle_event: "",
  POSTGRES_URL: "postgres://user:pass@localhost:5432/db",
  CLERK_SECRET_KEY: "sk_test_x",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_x",
  LLM_API_KEY: "synthetic-llm-key",
};

const PRODUCTION = {
  ...BASE,
  VERCEL_ENV: "production",
  NEXT_PUBLIC_APP_URL: "https://tengolugar.com",
  CRON_SECRET: "a-secret-of-sixteen-chars",
  CLOUDINARY_CLOUD_NAME: "cloud",
  CLOUDINARY_API_KEY: "key",
  CLOUDINARY_API_SECRET: "secret",
  NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "cloud",
};

const loadEnv = async (vars: Record<string, string | undefined>) => {
  for (const [key, value] of Object.entries(vars)) vi.stubEnv(key, value);
  return import("../env");
};

describe("env validation", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("accepts a complete production deploy", async () => {
    await expect(loadEnv(PRODUCTION)).resolves.toBeDefined();
  });

  it.each([undefined, "   "])(
    "rejects a missing or blank LLM_API_KEY at startup (%s)",
    async (key) => {
      await expect(
        loadEnv({ ...BASE, LLM_API_KEY: key, OPENAI_API_KEY: "legacy-key" }),
      ).rejects.toThrow("Invalid environment variables");
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain(
        "LLM_API_KEY",
      );
    },
  );

  it("applies the server-side LLM defaults", async () => {
    const { env } = await loadEnv({
      ...BASE,
      LLM_BASE_URL: undefined,
      LLM_MODEL: undefined,
      LLM_REASONING_EFFORT: undefined,
    });
    expect(env.LLM_BASE_URL).toBe("https://api.openai.com/v1");
    expect(env.LLM_MODEL).toBe("gpt-6-luna");
    expect(env.LLM_REASONING_EFFORT).toBe("none");
  });

  it.each([
    { flag: undefined, enabled: false },
    { flag: "false", enabled: false },
    { flag: "true", enabled: true },
  ])(
    "parses the copilot flag ($flag) as $enabled",
    async ({ flag, enabled }) => {
      const { env } = await loadEnv({ ...BASE, AGENDA_COPILOT_ENABLED: flag });
      expect(env.AGENDA_COPILOT_ENABLED).toBe(enabled);
    },
  );

  it("rejects an invalid copilot flag", async () => {
    await expect(
      loadEnv({ ...BASE, AGENDA_COPILOT_ENABLED: "yes" }),
    ).rejects.toThrow("Invalid environment variables");
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain(
      "AGENDA_COPILOT_ENABLED",
    );
  });

  it("builds the local selector from the validated server config", async () => {
    await loadEnv({
      ...BASE,
      NODE_ENV: "development",
      VERCEL: undefined,
      VERCEL_ENV: undefined,
      AGENDA_COPILOT_ENABLED: "true",
      LLM_API_KEY: " synthetic-key ",
      LLM_BASE_URL: "https://llm.example.test/v1",
      LLM_MODEL: "configured-model",
      LLM_REASONING_EFFORT: "medium",
    });
    const { selectAgendaSchedule } =
      await import("../lib/agenda-copilot-config");

    expect(selectAgendaSchedule).toBe(select);
    expect(createOpenAISelector).toHaveBeenCalledExactlyOnceWith({
      apiKey: "synthetic-key",
      baseURL: "https://llm.example.test/v1",
      model: "configured-model",
      reasoningEffort: "medium",
    });
  });

  it.each([
    { name: "disabled", vars: { AGENDA_COPILOT_ENABLED: undefined } },
    { name: "production", vars: { NODE_ENV: "production" } },
    { name: "Vercel", vars: { VERCEL: "1", VERCEL_URL: "app.vercel.app" } },
    { name: "CI", vars: { CI: "1" } },
  ])("does not construct a selector when $name", async ({ vars }) => {
    await loadEnv({
      ...BASE,
      NODE_ENV: "development",
      VERCEL: undefined,
      VERCEL_ENV: undefined,
      AGENDA_COPILOT_ENABLED: "true",
      ...vars,
    });
    const { selectAgendaSchedule } =
      await import("../lib/agenda-copilot-config");

    expect(selectAgendaSchedule).toBeUndefined();
    expect(createOpenAISelector).not.toHaveBeenCalled();
  });

  it.each(["production", "preview"])(
    "validates the LLM key during a Vercel %s build even when CI is set",
    async (target) => {
      const imported = loadEnv({
        ...PRODUCTION,
        CI: "1",
        VERCEL: "1",
        VERCEL_ENV: target,
        VERCEL_URL: "app-abc123.vercel.app",
        LLM_API_KEY: undefined,
      });
      const failure = await imported.then(
        () => undefined,
        (error: unknown) =>
          error instanceof Error ? error.message : undefined,
      );
      expect(failure).toBe("Invalid environment variables");
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain(
        "LLM_API_KEY",
      );
    },
  );

  it("leaves the existing build-time CI bypass for unrelated settings alone", async () => {
    const accepted = await loadEnv({
      ...PRODUCTION,
      CI: "1",
      VERCEL: "1",
      VERCEL_URL: "app-abc123.vercel.app",
      POSTGRES_URL: undefined,
    }).then(() => true);
    expect(accepted).toBe(true);
  });

  it("exposes the server and build-time client deployment IDs", async () => {
    const { env } = await loadEnv({
      ...BASE,
      VERCEL_DEPLOYMENT_ID: "dpl_current",
      NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID: "dpl_current",
    });
    expect(env.VERCEL_DEPLOYMENT_ID).toBe("dpl_current");
    expect(env.NEXT_PUBLIC_VERCEL_DEPLOYMENT_ID).toBe("dpl_current");
  });

  it("exposes the deployment's own Vercel hosts to the origin check", async () => {
    const { env } = await loadEnv({
      ...BASE,
      VERCEL: "1",
      VERCEL_URL: "app-abc123.vercel.app",
      VERCEL_BRANCH_URL: "app-git-feature.vercel.app",
    });
    expect(env.VERCEL_URL).toBe("app-abc123.vercel.app");
    expect(env.VERCEL_BRANCH_URL).toBe("app-git-feature.vercel.app");
  });

  it("refuses a Vercel deploy that does not expose VERCEL_URL", async () => {
    await expect(loadEnv({ ...BASE, VERCEL: "1" })).rejects.toThrow(
      "Invalid environment variables",
    );
  });

  it.each([
    "NEXT_PUBLIC_APP_URL",
    "CRON_SECRET",
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET",
    "NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME",
  ])("refuses a production deploy without %s", async (name) => {
    await expect(loadEnv({ ...PRODUCTION, [name]: undefined })).rejects.toThrow(
      "Invalid environment variables",
    );
  });

  it("requires the WhatsApp credentials in production only when the code is on", async () => {
    await expect(
      loadEnv({ ...PRODUCTION, WHATSAPP_BOOKING_CODE: "true" }),
    ).rejects.toThrow("Invalid environment variables");
  });

  it("accepts the WhatsApp code in production with both credentials", async () => {
    await expect(
      loadEnv({
        ...PRODUCTION,
        WHATSAPP_BOOKING_CODE: "true",
        WHATSAPP_PHONE_NUMBER_ID: "123",
        WHATSAPP_ACCESS_TOKEN: "token",
      }),
    ).resolves.toBeDefined();
  });

  it("keeps them optional outside production (local, preview)", async () => {
    await expect(
      loadEnv({
        ...BASE,
        VERCEL_ENV: "preview",
        WHATSAPP_BOOKING_CODE: "true",
      }),
    ).resolves.toBeDefined();
  });
});
