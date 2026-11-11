// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "../route";

const api = vi.hoisted(() => ({
  sendDueReminders: vi.fn(),
  expireWaitlist: vi.fn(),
  purgeRateLimits: vi.fn(),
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

  it("returns the reminder, waitlist and purge counts on success", async () => {
    const response = await GET(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      sent: 2,
      dropped: 3,
      failed: 1,
      waitlistExpired: 4,
      rateLimitsPurged: 7,
    });
  });
});
