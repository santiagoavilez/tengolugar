import { beforeEach, describe, expect, it, vi } from "vitest";

import { callerAs } from "../../../testing/professional-caller";
import {
  checkDepositProofRateLimit,
  createPublicBookingRouter,
} from "../public-booking.router";

const mockService = vi.hoisted(() => ({
  profile: vi.fn(),
  slots: vi.fn(),
  weekSlots: vi.fn(),
  create: vi.fn(),
  requestCode: vi.fn(),
  verifyCode: vi.fn(),
  get: vi.fn(),
  cancel: vi.fn(),
  reschedule: vi.fn(),
  rescheduleSlots: vi.fn(),
}));

const uuid = "123e4567-e89b-42d3-a456-426614174000";
const token = "a".repeat(43);

const hit = vi.hoisted(() => vi.fn((_key: string) => Promise.resolve(1)));
vi.mock("../../rate-limit/rate-limit.repository", () => ({
  createRateLimitRepository: vi.fn(() => ({ hit })),
}));
vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../public-booking.repository", () => ({
  createPublicBookingRepository: vi.fn(() => ({})),
}));
vi.mock("../public-booking.service", () => ({
  createPublicBookingService: vi.fn(() => mockService),
}));

// A visitor: no Clerk session at all.
const visitor = callerAs("publicBooking", createPublicBookingRouter())(null);

describe("public booking router", () => {
  beforeEach(() => vi.clearAllMocks());

  it("gives deposit uploads a separate per-IP counter and refuses a hit over its limit", async () => {
    const headers = new Headers({ "x-forwarded-for": "192.0.2.1, 192.0.2.2" });
    hit.mockResolvedValueOnce(21);
    await expect(checkDepositProofRateLimit(headers)).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    expect(hit.mock.calls.map(([key]) => key)).toEqual([
      "depositProofUpload:192.0.2.1",
    ]);
  });

  it("normalizes code inputs, strips tenant ids and rate limits request and verify separately", async () => {
    await visitor.requestCode({
      slug: "manuel",
      clientPhone: "2984 111222",
      accountId: "evil",
    });
    await visitor.verifyCode({
      slug: "manuel",
      clientPhone: "2984 111222",
      code: "123456",
      accountId: "evil",
    });
    expect(mockService.requestCode).toHaveBeenCalledWith({
      slug: "manuel",
      clientPhone: "5492984111222",
    });
    expect(mockService.verifyCode).toHaveBeenCalledWith({
      slug: "manuel",
      clientPhone: "5492984111222",
      code: "123456",
    });
    expect(hit.mock.calls.map(([key]) => key)).toEqual([
      "bookingCodeRequest:unknown",
      "bookingCodeVerify:unknown",
    ]);
    hit.mockResolvedValueOnce(11);
    await expect(
      visitor.requestCode({ slug: "manuel", clientPhone: "2984 111222" }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(mockService.requestCode).toHaveBeenCalledTimes(1);
    await expect(
      visitor.verifyCode({
        slug: "manuel",
        clientPhone: "2984 111222",
        code: "12345",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.verifyCode).toHaveBeenCalledTimes(1);
  });

  it("forwards the proof token only as booking input", async () => {
    await visitor.create({
      slug: "manuel",
      serviceId: uuid,
      startsAt: new Date(),
      clientName: "Juan",
      clientPhone: "2984 111222",
      proofToken: token,
    });
    expect(mockService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        proofToken: token,
        clientPhone: "5492984111222",
      }),
    );
  });

  it("reschedules by token only, strips owner/service input, and shares the cancellation budget", async () => {
    const startsAt = new Date();
    await visitor.rescheduleSlots({ token, date: "2026-11-09" });
    await visitor.reschedule({
      token,
      startsAt,
      accountId: "evil",
      serviceId: uuid,
    });
    expect(mockService.rescheduleSlots).toHaveBeenCalledWith(
      token,
      "2026-11-09",
    );
    expect(mockService.reschedule).toHaveBeenCalledWith({ token, startsAt });
    expect(hit).toHaveBeenCalledWith("bookingCancel:unknown", expect.any(Date));
    hit.mockResolvedValueOnce(21);
    await expect(visitor.reschedule({ token, startsAt })).rejects.toMatchObject(
      { code: "TOO_MANY_REQUESTS" },
    );
    expect(mockService.reschedule).toHaveBeenCalledTimes(1);
  });

  it("serves every procedure without a session and delegates", async () => {
    const startsAt = new Date("2026-11-09T13:00:00Z");

    await visitor.profile({ slug: "manuel" });
    await visitor.slots({
      slug: "manuel",
      serviceId: uuid,
      date: "2026-11-09",
    });
    await visitor.create({
      slug: "manuel",
      serviceId: uuid,
      startsAt,
      clientName: "Juan",
      clientPhone: "2984 111222",
      status: "confirmed",
      accountId: "evil",
    });
    await visitor.get({ token });
    await visitor.cancel({ token });

    expect(mockService.profile).toHaveBeenCalledWith("manuel");
    expect(mockService.slots).toHaveBeenCalledWith(
      "manuel",
      uuid,
      "2026-11-09",
    );
    // The phone arrives normalized and unknown keys never reach the service.
    expect(mockService.create).toHaveBeenCalledWith({
      slug: "manuel",
      serviceId: uuid,
      startsAt,
      clientName: "Juan",
      clientPhone: "5492984111222",
    });
    expect(mockService.get).toHaveBeenCalledWith(token);
    expect(mockService.cancel).toHaveBeenCalledWith(token);
  });

  it("refuses create and cancel over the per-IP limit, each with its own counter", async () => {
    hit.mockResolvedValueOnce(6).mockResolvedValueOnce(21);

    await expect(
      visitor.create({
        slug: "manuel",
        serviceId: uuid,
        startsAt: new Date(),
        clientName: "Juan",
        clientPhone: "2984 111222",
      }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    await expect(visitor.cancel({ token })).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
    // Reads are not limited.
    await visitor.get({ token });

    expect(mockService.create).not.toHaveBeenCalled();
    expect(mockService.cancel).not.toHaveBeenCalled();
    expect(hit.mock.calls.map(([key]) => key)).toEqual([
      "bookingCreate:unknown",
      "bookingCancel:unknown",
    ]);
  });

  it("never reaches the service when the counter fails", async () => {
    const logged = vi.spyOn(console, "error").mockReturnValue();
    hit.mockRejectedValueOnce(new Error("db down"));

    try {
      await expect(
        visitor.create({
          slug: "manuel",
          serviceId: uuid,
          startsAt: new Date(),
          clientName: "Juan",
          clientPhone: "2984 111222",
        }),
      ).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
      expect(mockService.create).not.toHaveBeenCalled();
    } finally {
      logged.mockRestore();
    }
  });

  it("rejects malformed input before reaching the service", async () => {
    await expect(visitor.get({ token: "short" })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(
      visitor.slots({ slug: "manuel", serviceId: "x", date: "2026-11-09" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      visitor.create({
        slug: "manuel",
        serviceId: uuid,
        startsAt: new Date(),
        clientName: "Juan",
        clientPhone: "123",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.get).not.toHaveBeenCalled();
    expect(mockService.slots).not.toHaveBeenCalled();
    expect(mockService.create).not.toHaveBeenCalled();
  });

  it("serves weekSlots without a session and validates the week start", async () => {
    await visitor.weekSlots({
      slug: "manuel",
      serviceId: uuid,
      weekStart: "2026-11-09",
    });
    expect(mockService.weekSlots).toHaveBeenCalledWith(
      "manuel",
      uuid,
      "2026-11-09",
    );
    await expect(
      visitor.weekSlots({
        slug: "manuel",
        serviceId: uuid,
        weekStart: "2026-02-31",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.weekSlots).toHaveBeenCalledTimes(1);
  });
});
