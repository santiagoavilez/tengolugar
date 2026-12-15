import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  callerAs,
  professionalContext,
} from "../../../testing/professional-caller";
import { createWaitlistRouter, waitlistHooks } from "../waitlist.router";
import { createWaitlistService } from "../waitlist.service";

const mockService = vi.hoisted(() => ({
  join: vi.fn(),
  pending: vi.fn(),
  markNotified: vi.fn(),
  onSlotFreed: vi.fn(),
  onBooked: vi.fn(),
  expireDue: vi.fn(),
}));
// Read once when the router module loads: the code is required in this file.
const previousFlag = vi.hoisted(() => {
  const previous = process.env.WHATSAPP_BOOKING_CODE;
  process.env.WHATSAPP_BOOKING_CODE = "true";
  return previous;
});
// Never leak the flag into other files that share this worker.
afterAll(() => {
  if (previousFlag === undefined) delete process.env.WHATSAPP_BOOKING_CODE;
  else process.env.WHATSAPP_BOOKING_CODE = previousFlag;
});
const isVerified = vi.hoisted(() => vi.fn());
vi.mock("../../phone-verification/phone-verification.repository", () => ({
  createPhoneVerificationRepository: vi.fn(() => ({})),
}));
vi.mock("../../phone-verification/phone-verification.service", () => ({
  createPhoneVerificationService: vi.fn(() => ({ isVerified })),
}));
const countSent = vi.hoisted(() => vi.fn().mockResolvedValue(0));
vi.mock("../../whatsapp-message/whatsapp-message.repository", () => ({
  createWhatsAppMessageRepository: vi.fn(() => ({
    record: vi.fn(),
    countSent,
  })),
}));
vi.mock("../../../lib/demo", () => ({
  isDemoUser: (id: string | null) => id === "user_demo",
}));
const mockAccountRepo = vi.hoisted(() => ({
  findContextByClerkUserId: vi.fn(),
}));

const hit = vi.hoisted(() => vi.fn((_key: string) => Promise.resolve(1)));
vi.mock("../../rate-limit/rate-limit.repository", () => ({
  createRateLimitRepository: vi.fn(() => ({ hit })),
}));
vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../../account/account.repository", () => ({
  createAccountRepository: vi.fn(() => mockAccountRepo),
}));
vi.mock("../waitlist.repository", () => ({
  createWaitlistRepository: vi.fn(() => ({})),
}));
vi.mock("../waitlist.service", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../waitlist.service")>()),
  createWaitlistService: vi.fn(() => mockService),
}));

const as = callerAs("waitlist", createWaitlistRouter());
// Captured before beforeEach clears the mock: the service is built at import.
const [serviceDeps] = vi.mocked(createWaitlistService).mock.calls[0] ?? [];
const uuid = "123e4567-e89b-42d3-a456-426614174000";

describe("waitlist router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAccountRepo.findContextByClerkUserId.mockResolvedValue(
      professionalContext,
    );
  });

  it("lets a signed-out client join with a normalized WhatsApp", async () => {
    await as(null).join({
      slug: "santi",
      clientName: " Ana ",
      clientPhone: "2984 12-3456",
      preferredDate: null,
      preferredBand: "morning",
    });

    expect(mockService.join).toHaveBeenCalledWith({
      slug: "santi",
      clientName: "Ana",
      clientPhone: "5492984123456",
      preferredDate: null,
      preferredBand: "morning",
    });
  });

  it("passes the proof token through to the service", async () => {
    await as(null).join({
      slug: "santi",
      clientName: "Ana",
      clientPhone: "2984123456",
      preferredDate: null,
      preferredBand: "any",
      proofToken: "t".repeat(43),
    });

    expect(mockService.join).toHaveBeenCalledWith(
      expect.objectContaining({ proofToken: "t".repeat(43) }),
    );
  });

  it("checks the phone proof of the barber's account, except on the demo", async () => {
    const deps = serviceDeps;
    if (!deps) throw new Error("waitlist service not created");
    isVerified.mockResolvedValue(false);

    await expect(
      deps.phoneProof(
        { accountId: "acc_1", clerkUserId: "user_1", plan: "pro" },
        "5492984123456",
        "t".repeat(43),
      ),
    ).resolves.toBe("missing");
    expect(isVerified).toHaveBeenCalledWith(
      "acc_1",
      "5492984123456",
      "t".repeat(43),
    );
    await expect(
      deps.phoneProof(
        { accountId: "acc_demo", clerkUserId: "user_demo", plan: "pro" },
        "5492984123456",
      ),
    ).resolves.toBe("proven");
  });

  it("joins without a code once the plan's WhatsApp messages run out, but a valid proof still counts", async () => {
    const deps = serviceDeps;
    if (!deps) throw new Error("waitlist service not created");
    isVerified.mockResolvedValue(false);
    countSent.mockResolvedValueOnce(80);

    await expect(
      deps.phoneProof(
        { accountId: "acc_1", clerkUserId: "user_1", plan: "basico" },
        "5492984123456",
      ),
    ).resolves.toBe("code_free");
    await expect(
      deps.phoneProof(
        { accountId: "acc_1", clerkUserId: "user_1", plan: "free" },
        "5492984123456",
      ),
    ).resolves.toBe("code_free");

    isVerified.mockResolvedValue(true);
    await expect(
      deps.phoneProof(
        { accountId: "acc_1", clerkUserId: "user_1", plan: "free" },
        "5492984123456",
        "t".repeat(43),
      ),
    ).resolves.toBe("proven");
  });

  it("refuses joining over the per-IP limit", async () => {
    hit.mockResolvedValueOnce(21);

    await expect(
      as(null).join({
        slug: "santi",
        clientName: "Ana",
        clientPhone: "2984123456",
        preferredDate: null,
        preferredBand: "any",
      }),
    ).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
    expect(mockService.join).not.toHaveBeenCalled();
    expect(hit).toHaveBeenCalledWith("waitlistJoin:unknown", expect.any(Date));
  });

  it("rejects a phone that is not a WhatsApp and an unknown band", async () => {
    const base = {
      slug: "santi",
      clientName: "Ana",
      preferredDate: null,
      preferredBand: "any",
    };
    await expect(
      as(null).join({ ...base, clientPhone: "123" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      as(null).join({
        ...base,
        clientPhone: "2984123456",
        preferredBand: "noche",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.join).not.toHaveBeenCalled();
  });

  it("scopes the barber's list and marks to the ids from context", async () => {
    const startsAt = new Date("2026-11-10T13:00:00Z");
    await as("user_1").pending();
    await as("user_1").markNotified({
      entryId: uuid,
      startsAt,
      professionalId: "evil",
    });

    expect(mockService.pending).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "user_1",
    );
    expect(mockService.markNotified).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      uuid,
      startsAt,
    );
  });

  it("keeps the barber's list for signed-in barbers", async () => {
    await expect(as(null).pending()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(mockService.pending).not.toHaveBeenCalled();
  });

  it("forwards the booking hooks to the service", async () => {
    const slot = { accountId: "a", professionalId: "p", startsAt: new Date() };
    mockService.onSlotFreed.mockResolvedValue(undefined);
    mockService.onBooked.mockResolvedValue(undefined);
    await waitlistHooks.onSlotFreed(slot);
    await waitlistHooks.onBooked("p", "549");
    expect(mockService.onSlotFreed).toHaveBeenCalledWith(slot);
    expect(mockService.onBooked).toHaveBeenCalledWith("p", "549");
  });

  it("answers a cancellation within 3.5 s even when the waitlist hangs", async () => {
    vi.useFakeTimers();
    try {
      mockService.onSlotFreed.mockReturnValue(new Promise(() => undefined));
      let done = false;
      const freed = waitlistHooks
        .onSlotFreed({
          accountId: "a",
          professionalId: "p",
          startsAt: new Date(),
        })
        .then(() => (done = true));
      await vi.advanceTimersByTimeAsync(3499);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await freed;
      expect(done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("confirms a booking within 3.5 s even when closing the entry hangs", async () => {
    vi.useFakeTimers();
    try {
      mockService.onBooked.mockReturnValue(new Promise(() => undefined));
      let done = false;
      const booked = waitlistHooks
        .onBooked("p", "549")
        .then(() => (done = true));
      await vi.advanceTimersByTimeAsync(3499);
      expect(done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await booked;
      expect(done).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
