// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "../route";

const api = vi.hoisted(() => ({
  sendDueReminders: vi.fn(),
  expireWaitlist: vi.fn(),
  purgeRateLimits: vi.fn(),
  retryPhotoDeletions: vi.fn(),
}));

vi.mock("@acme/api", () => api);
vi.mock("~/env", () => ({ env: { CRON_SECRET: "test-secret" } }));

const request = new Request("http://localhost/api/cron/booking-reminders", {
  headers: { authorization: "Bearer test-secret" },
});

describe("booking reminders cron", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, "info").mockReturnValue();
    vi.spyOn(console, "error").mockReturnValue();
    api.sendDueReminders.mockResolvedValue({ sent: 2, dropped: 3, failed: 1 });
    api.expireWaitlist.mockResolvedValue(4);
    api.purgeRateLimits.mockResolvedValue(7);
    api.retryPhotoDeletions.mockResolvedValue({ deleted: 5, stopped: false });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("purges counters even when sending reminders rejects", async () => {
    const error = new Error("reminders failed");
    api.sendDueReminders.mockRejectedValueOnce(error);

    await expect(GET(request)).rejects.toBe(error);

    expect(api.purgeRateLimits).toHaveBeenCalledOnce();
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

  it("returns the reminder, waitlist, purge and photo counts on success", async () => {
    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      sent: 2,
      dropped: 3,
      failed: 1,
      waitlistExpired: 4,
      rateLimitsPurged: 7,
      photosDeleted: { deleted: 5, stopped: false },
    });
  });
});
