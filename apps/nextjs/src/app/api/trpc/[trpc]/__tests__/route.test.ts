import { beforeEach, describe, expect, it, vi } from "vitest";

import { createTRPCClerkContext } from "@acme/api";

import { selectAgendaSchedule } from "~/lib/agenda-copilot-config";
import { POST } from "../route";

const { fetchRequestHandler } = vi.hoisted(() => ({
  fetchRequestHandler:
    vi.fn<
      (opts: { createContext: () => Promise<unknown> }) => Promise<Response>
    >(),
}));

vi.mock("@trpc/server/adapters/fetch", () => ({ fetchRequestHandler }));
vi.mock("@sentry/nextjs", () => ({ captureException: vi.fn() }));
vi.mock("@acme/api", () => ({
  appRouter: {},
  createTRPCClerkContext: vi.fn(),
}));
vi.mock("~/lib/agenda-copilot-config", () => ({
  selectAgendaSchedule: vi.fn(),
}));
vi.mock("~/env", () => ({
  env: {
    NODE_ENV: "production",
    NEXT_PUBLIC_APP_URL: "https://tengolugar.example",
    VERCEL_URL: "tengolugar-abc123.vercel.app",
    VERCEL_BRANCH_URL: "tengolugar-git-feature.vercel.app",
  },
}));

const post = (origin?: string) =>
  POST(
    new Request("https://tengolugar.example/api/trpc/x", {
      method: "POST",
      headers: origin ? { Origin: origin } : {},
    }),
  );

describe("tRPC origin check", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchRequestHandler.mockResolvedValue(new Response(null, { status: 200 }));
  });

  it.each([
    "https://tengolugar.example",
    "https://tengolugar-abc123.vercel.app",
    "https://tengolugar-git-feature.vercel.app",
  ])("serves the app's own origin %s", async (origin) => {
    expect((await post(origin)).status).toBe(200);
  });

  it("serves requests without an Origin (server to server)", async () => {
    expect((await post()).status).toBe(200);
  });

  it("passes the configured server selector into the request context", async () => {
    const request = new Request("https://tengolugar.example/api/trpc/x", {
      method: "POST",
    });
    await POST(request);
    const createContext = fetchRequestHandler.mock.calls[0]?.[0].createContext;
    if (!createContext) throw new Error("Expected the tRPC context factory");
    await createContext();
    expect(createTRPCClerkContext).toHaveBeenCalledWith(
      request.headers,
      selectAgendaSchedule,
    );
  });

  it.each([
    "https://someone-else.vercel.app",
    "https://evil.example",
    "http://localhost:3000",
  ])("refuses a foreign origin %s", async (origin) => {
    expect((await post(origin)).status).toBe(403);
    expect(fetchRequestHandler).not.toHaveBeenCalled();
  });
});
