import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  clientIp,
  createRateLimitService,
  RATE_LIMITS,
} from "../rate-limit.service";

const rule = { name: "bookingCreate", limit: 3 };
const repository = { hit: vi.fn(), deleteBefore: vi.fn() };
let now = new Date("2030-01-01T10:20:00Z");
const service = createRateLimitService({ repository, now: () => now });

describe("rate limit service", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    now = new Date("2030-01-01T10:20:00Z");
  });

  it("limits booking creation to five attempts per IP per hour", () => {
    // Product decision of 2026-11-11.
    expect(RATE_LIMITS.bookingCreate.limit).toBe(5);
  });

  it("counts one hit per rule and IP in the hour that contains now", async () => {
    repository.hit.mockResolvedValue(1);

    await service.check(rule, "1.2.3.4");

    expect(repository.hit).toHaveBeenCalledWith(
      "bookingCreate:1.2.3.4",
      new Date("2030-01-01T10:00:00Z"),
    );
  });

  it("allows the hit that reaches the limit and refuses the next one in Spanish", async () => {
    repository.hit.mockResolvedValue(3);
    await expect(service.check(rule, "1.2.3.4")).resolves.toBeUndefined();

    repository.hit.mockResolvedValue(4);
    await expect(service.check(rule, "1.2.3.4")).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
      message: "Demasiados intentos. Probá de nuevo más tarde.",
    });
  });

  it("starts a new count when the hour changes", async () => {
    repository.hit.mockResolvedValue(1);
    now = new Date("2030-01-01T11:00:00Z");

    await service.check(rule, "1.2.3.4");

    expect(repository.hit).toHaveBeenCalledWith(
      "bookingCreate:1.2.3.4",
      new Date("2030-01-01T11:00:00Z"),
    );
  });

  it("counts requests without an IP together instead of letting them through", async () => {
    repository.hit.mockResolvedValue(1);

    await service.check(rule, null);

    expect(repository.hit).toHaveBeenCalledWith(
      "bookingCreate:unknown",
      expect.any(Date),
    );
  });

  it("refuses and logs when the counter cannot be written", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    const error = new Error("db down");
    repository.hit.mockRejectedValue(error);

    try {
      await expect(service.check(rule, "1.2.3.4")).rejects.toMatchObject({
        code: "SERVICE_UNAVAILABLE",
        message: "No pudimos procesar el pedido. Probá de nuevo en un momento.",
      });
      expect(logged).toHaveBeenCalledWith("rate limit unavailable", error);
    } finally {
      logged.mockRestore();
    }
  });

  it("purges the counters older than one day", async () => {
    repository.deleteBefore.mockResolvedValue(7);

    expect(await service.purge()).toBe(7);
    expect(repository.deleteBefore).toHaveBeenCalledWith(
      new Date("2029-12-31T10:20:00Z"),
    );
  });
});

describe("clientIp", () => {
  it("takes the first address of x-forwarded-for", () => {
    const headers = new Headers({ "x-forwarded-for": "1.2.3.4, 10.0.0.1" });
    expect(clientIp(headers)).toBe("1.2.3.4");
  });

  it("is null without the header or without headers at all", () => {
    expect(clientIp(new Headers())).toBeNull();
    expect(clientIp(new Headers({ "x-forwarded-for": "" }))).toBeNull();
    expect(clientIp(undefined)).toBeNull();
  });
});
