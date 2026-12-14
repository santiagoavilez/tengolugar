// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The minimum a deploy always needs; each test adds or removes the rest.
const BASE = {
  CI: "",
  npm_lifecycle_event: "",
  POSTGRES_URL: "postgres://user:pass@localhost:5432/db",
  CLERK_SECRET_KEY: "sk_test_x",
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_x",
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
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("accepts a complete production deploy", async () => {
    await expect(loadEnv(PRODUCTION)).resolves.toBeDefined();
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
  it("starts without any copilot setting", async () => {
    const { env } = await loadEnv(BASE);
    expect(env.AGENDA_COPILOT_ENABLED).toBeUndefined();
    expect(env.LLM_API_KEY).toBeUndefined();
  });

  it("accepts a production deploy that has the LLM settings but not the flag", async () => {
    await expect(
      loadEnv({ ...PRODUCTION, LLM_API_KEY: "synthetic-llm-key" }),
    ).resolves.toBeDefined();
  });

  it.each([
    ["AGENDA_COPILOT_ENABLED", "yes"],
    ["LLM_BASE_URL", "ftp://llm.example.test/v1"],
    ["LLM_REASONING_EFFORT", "minimal"],
    ["LLM_API_KEY", "   "],
    ["COPILOT_TRACE_SECRET", "too-short"],
  ])("rejects an invalid %s when it is set", async (name, value) => {
    await expect(loadEnv({ ...BASE, [name]: value })).rejects.toThrow(
      "Invalid environment variables",
    );
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain(name);
  });

  it("treats blank copilot settings as not set, even in production", async () => {
    const { env } = await loadEnv({
      ...PRODUCTION,
      AGENDA_COPILOT_ENABLED: "",
      LLM_API_KEY: "",
      LLM_BASE_URL: "",
      LLM_MODEL: "",
      LLM_REASONING_EFFORT: "",
    });
    expect(env.AGENDA_COPILOT_ENABLED).toBeUndefined();
    expect(env.LLM_API_KEY).toBeUndefined();
    expect(env.LLM_BASE_URL).toBeUndefined();
  });

  // .env.example ships it blank: a fresh checkout must still build.
  it("treats a blank Sentry DSN as Sentry off", async () => {
    const { env } = await loadEnv({ ...BASE, NEXT_PUBLIC_SENTRY_DSN: "" });
    expect(env.NEXT_PUBLIC_SENTRY_DSN).toBeUndefined();
  });

  it("still rejects a Sentry DSN that is not a URL", async () => {
    await expect(
      loadEnv({ ...BASE, NEXT_PUBLIC_SENTRY_DSN: "not-a-url" }),
    ).rejects.toThrow("Invalid environment variables");
  });
});
