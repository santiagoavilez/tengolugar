// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET, maxDuration } from "../route";

const api = vi.hoisted(() => ({
  sendDueReminders: vi.fn(),
  expireWaitlist: vi.fn(),
  purgeRateLimits: vi.fn(),
  retryPhotoDeletions: vi.fn(),
  purgeCopilotTraces: vi.fn(),
}));

const sentry = vi.hoisted(() => ({
  withMonitor: vi.fn(),
  captureException: vi.fn(),
}));
const env = vi.hoisted(() => ({
  CRON_SECRET: "test-secret",
  NEXT_PUBLIC_VERCEL_ENV: undefined as string | undefined,
}));

vi.mock("@acme/api", () => api);
vi.mock("@sentry/nextjs", () => sentry);
vi.mock("~/env", () => ({ env }));

const request = new Request("http://localhost/api/cron/booking-reminders", {
  headers: { authorization: "Bearer test-secret" },
});

describe("booking reminders cron", () => {
  it("allows the Hobby Fluid compute maximum of 300 seconds", () => {
    expect(maxDuration).toBe(300);
  });

  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "info").mockReturnValue();
    vi.spyOn(console, "error").mockReturnValue();
    api.sendDueReminders.mockResolvedValue({
      sent: 2,
      dropped: 3,
      failed: 1,
      unconfirmed: 1,
    });
    api.expireWaitlist.mockResolvedValue(4);
    api.purgeRateLimits.mockResolvedValue(7);
    api.retryPhotoDeletions.mockResolvedValue({ deleted: 5, stopped: false });
    api.purgeCopilotTraces.mockResolvedValue(6);
    sentry.withMonitor.mockImplementation((_slug, run: () => unknown) => run());
    env.NEXT_PUBLIC_VERCEL_ENV = undefined;
  });

  it("reports each production run to the Sentry Crons monitor", async () => {
    env.NEXT_PUBLIC_VERCEL_ENV = "production";

    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(sentry.withMonitor).toHaveBeenCalledWith(
      "booking-reminders",
      expect.any(Function),
      expect.objectContaining({
        schedule: { type: "crontab", value: "0 * * * *" },
        // Above maxDuration (5 min), so a run that uses it all is not "timed out".
        maxRuntime: 6,
      }),
    );
  });

  it("runs without the monitor outside production (no false missed runs)", async () => {
    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(sentry.withMonitor).not.toHaveBeenCalled();
    expect(api.sendDueReminders).toHaveBeenCalledOnce();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("purges counters and copilot traces even when sending reminders rejects", async () => {
    const error = new Error("reminders failed");
    api.sendDueReminders.mockRejectedValueOnce(error);

    await expect(GET(request)).rejects.toBe(error);

    expect(api.purgeRateLimits).toHaveBeenCalledOnce();
    expect(api.purgeCopilotTraces).toHaveBeenCalledOnce();
  });

  it("sends reminders even when purging counters rejects", async () => {
    const error = new Error("purge failed");
    api.purgeRateLimits.mockRejectedValueOnce(error);

    const response = await GET(request);

    expect(api.sendDueReminders).toHaveBeenCalledOnce();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ rateLimitsPurged: null });
    expect(console.error).toHaveBeenCalledWith(
      "cron rate limit purge failed",
      error,
    );
  });

  it("sends reminders after the purge exceeds its 5 s budget", async () => {
    vi.useFakeTimers();
    try {
      api.purgeRateLimits.mockReturnValueOnce(new Promise<number>(vi.fn()));

      const pending = GET(request);
      await vi.advanceTimersByTimeAsync(4999);
      expect(api.sendDueReminders).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(2);
      const response = await pending;

      expect(api.sendDueReminders).toHaveBeenCalledOnce();
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ rateLimitsPurged: null });
      expect(console.error).toHaveBeenCalledWith(
        "cron rate limit purge failed",
        expect.any(Error),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends reminders after the copilot trace purge exceeds its 5 s budget", async () => {
    vi.useFakeTimers();
    try {
      api.purgeCopilotTraces.mockReturnValueOnce(new Promise<number>(vi.fn()));

      const pending = GET(request);
      await vi.advanceTimersByTimeAsync(5001);
      const response = await pending;

      expect(api.sendDueReminders).toHaveBeenCalledOnce();
      expect(await response.json()).toMatchObject({
        copilotTracesPurged: null,
      });
      expect(console.error).toHaveBeenCalledWith(
        "cron copilot trace purge failed",
        expect.any(Error),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("still answers when retrying photo deletions rejects", async () => {
    const error = new Error("storage down");
    api.retryPhotoDeletions.mockRejectedValueOnce(error);

    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      sent: 2,
      photosDeleted: null,
    });
    expect(console.error).toHaveBeenCalledWith(
      "cron photo deletion retry failed",
      error,
    );
  });

  it("still answers when the copilot trace purge rejects", async () => {
    const error = new Error("db down");
    api.purgeCopilotTraces.mockRejectedValueOnce(error);

    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      sent: 2,
      copilotTracesPurged: null,
    });
    expect(console.error).toHaveBeenCalledWith(
      "cron copilot trace purge failed",
      error,
    );
  });

  it("returns the reminder, waitlist, purge and photo counts on success", async () => {
    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      sent: 2,
      dropped: 3,
      failed: 1,
      unconfirmed: 1,
      waitlistExpired: 4,
      rateLimitsPurged: 7,
      copilotTracesPurged: 6,
      photosDeleted: { deleted: 5, stopped: false },
    });
  });
});
