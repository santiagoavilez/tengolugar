import { describe, expect, it, vi } from "vitest";

import { verifiedPhonePort } from "../../../testing/phone-verification-port-fake";
import { createPublicBookingService } from "../public-booking.service";

// Thursday 2026-11-05 09:00 in Buenos Aires; the slot is Monday 10:00 local.
const NOW = new Date("2026-11-05T12:00:00Z");
const STARTS = new Date("2026-11-09T13:00:00Z");

const profile = (deposit: { depositAmount: number | null }) => ({
  professional: {
    id: "pro_1",
    accountId: "acc_1",
    name: "Ana",
    slug: "ana",
    whatsapp: "5492984123456",
    photoPublicId: null,
    bio: null,
    minLeadMinutes: 0,
    clerkUserId: "user_ana",
    transferAlias: "ana.unas",
    ...deposit,
  },
  account: {
    timezone: "America/Argentina/Buenos_Aires",
    slotStepMin: 30,
    holdMinutes: 45,
    locationName: null,
    locationAddress: null,
    city: null,
    province: null,
    accessStatus: "active",
    accessUntil: new Date("2026-12-31T00:00:00Z"),
  },
});

const setup = (deposit: { depositAmount: number | null }) => {
  const repository = {
    findProfile: vi.fn().mockResolvedValue(profile(deposit)),
    findService: vi.fn().mockResolvedValue({
      id: "svc_1",
      name: "Semipermanente",
      durationMin: 60,
      price: 15000,
      isActive: true,
    }),
    listWeekly: vi
      .fn()
      .mockResolvedValue([{ dayOfWeek: 1, startMinute: 540, endMinute: 780 }]),
    listExceptions: vi.fn().mockResolvedValue([]),
    listBookings: vi.fn().mockResolvedValue([]),
    insertWithPhoneLimit: vi.fn().mockResolvedValue({ id: "bk_1" }),
  };
  const service = createPublicBookingService({
    repository: repository as never,
    phoneVerification: verifiedPhonePort(),
    now: () => NOW,
    generateToken: () => "token-token-token-token-token-token-1234",
    notifyBarber: vi.fn().mockResolvedValue(undefined),
    recordNotice: vi.fn().mockResolvedValue(undefined),
  });
  const book = () =>
    service.create({
      slug: "ana",
      serviceId: "svc_1",
      startsAt: STARTS,
      clientName: "Juli",
      clientPhone: "5492984111222",
      proofToken: "valid",
    });
  const inserted = () =>
    repository.insertWithPhoneLimit.mock.calls[0]?.[2] as Record<
      string,
      unknown
    >;
  return { book, inserted };
};

describe("public booking with a deposit (S5)", () => {
  it("starts pending, holds the slot for the account's minutes and keeps the amount", async () => {
    const { book, inserted } = setup({ depositAmount: 5000 });

    const result = await book();

    expect(inserted()).toMatchObject({
      status: "pending_deposit",
      holdExpiresAt: new Date(NOW.getTime() + 45 * 60_000),
      depositAmount: 5000,
    });
    expect(result.deposit).toEqual({
      amount: 5000,
      alias: "ana.unas",
      holdExpiresAt: new Date(NOW.getTime() + 45 * 60_000),
    });
  });

  it("confirms right away when the professional asks for no deposit", async () => {
    const { book, inserted } = setup({ depositAmount: null });

    const result = await book();

    expect(inserted()).toMatchObject({
      status: "confirmed",
      holdExpiresAt: null,
      depositAmount: null,
    });
    expect(result.deposit).toBeNull();
  });
});
