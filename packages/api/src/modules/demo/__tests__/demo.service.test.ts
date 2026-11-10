import { beforeEach, describe, expect, it, vi } from "vitest";

import { createDemoService } from "../demo.service";

const NOW = new Date("2026-11-10T06:00:00Z");

const createTestService = (demoUserId: string | null) => {
  const repository = { replaceDemoAccount: vi.fn() };
  const service = createDemoService({
    repository,
    demoUserId,
    now: () => NOW,
  });
  return { service, repository };
};

describe("demo service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("reseeds the demo user's account from the current time", async () => {
    const { service, repository } = createTestService("user_demo");
    repository.replaceDemoAccount.mockResolvedValue({
      accountId: "a1",
      bookings: 40,
    });

    const result = await service.reset();

    expect(result).toEqual({ skipped: false, accountId: "a1", bookings: 40 });
    expect(repository.replaceDemoAccount).toHaveBeenCalledWith(
      "user_demo",
      expect.objectContaining({
        professional: expect.objectContaining({ slug: "demo" }),
      }),
    );
  });

  it("does nothing while the demo is off", async () => {
    const { service, repository } = createTestService(null);

    expect(await service.reset()).toEqual({ skipped: true });
    expect(repository.replaceDemoAccount).not.toHaveBeenCalled();
  });
});
