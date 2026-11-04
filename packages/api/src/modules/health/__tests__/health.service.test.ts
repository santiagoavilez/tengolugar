import { beforeEach, describe, expect, it, vi } from "vitest";

import { createHealthService } from "../health.service";

const createTestService = () => {
  const now = vi.fn(() => new Date("2026-11-03T12:00:00.000Z"));
  const service = createHealthService({ now });
  return { service, now };
};

describe("health service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("reports status ok with the injected clock", () => {
    const { service, now } = createTestService();
    now.mockReturnValue(new Date("2026-11-03T12:00:00.000Z"));

    expect(service.check()).toEqual({
      status: "ok",
      timestamp: "2026-11-03T12:00:00.000Z",
    });
  });
});
