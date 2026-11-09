import { beforeEach, describe, expect, it, vi } from "vitest";

import { createCallerFactory, createTRPCRouter } from "../../../trpc";
import {
  createBookingReminderRouter,
  sendDueReminders,
} from "../booking-reminder.router";

const mockService = vi.hoisted(() => ({
  publicKey: vi.fn(),
  status: vi.fn(),
  subscribe: vi.fn(),
  unsubscribe: vi.fn(),
  sendDue: vi.fn(),
}));

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("@clerk/nextjs/server", () => ({ auth: vi.fn() }));
vi.mock("../booking-reminder.repository", () => ({
  createBookingReminderRepository: vi.fn(() => ({})),
}));
vi.mock("../booking-reminder.service", () => ({
  createBookingReminderService: vi.fn(() => mockService),
}));

const appRouter = createTRPCRouter({
  bookingReminder: createBookingReminderRouter(),
});
const caller = createCallerFactory(appRouter)({
  auth: {},
} as any).bookingReminder;

const token = "t".repeat(43);
const device = {
  endpoint: "https://fcm.googleapis.com/fcm/send/1",
  p256dh: "BNcR",
  auth: "tBHI",
};

describe("booking reminder router", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("delegates by token without a session", async () => {
    mockService.publicKey.mockReturnValue("BPublic");
    mockService.status.mockResolvedValue({ on: false });

    expect(await caller.publicKey()).toBe("BPublic");
    expect(await caller.status({ token })).toEqual({ on: false });
    await caller.subscribe({ token, ...device, bookingId: "evil" } as any);
    await caller.unsubscribe({ token });

    expect(mockService.status).toHaveBeenCalledWith(token);
    expect(mockService.subscribe).toHaveBeenCalledWith(token, device);
    expect(mockService.unsubscribe).toHaveBeenCalledWith(token);
  });

  it("refuses an endpoint outside the browser push services", async () => {
    await expect(
      caller.subscribe({
        token,
        ...device,
        endpoint: "https://internal.example/hook",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockService.subscribe).not.toHaveBeenCalled();
  });

  it("exposes the daily send for the cron route", async () => {
    mockService.sendDue.mockResolvedValue({ sent: 2, dropped: 0, failed: 0 });

    expect(await sendDueReminders()).toEqual({
      sent: 2,
      dropped: 0,
      failed: 0,
    });
  });
});
