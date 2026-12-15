import { describe, expect, it, vi } from "vitest";

import { verifiedPhonePort } from "../../../testing/phone-verification-port-fake";
import { createPublicBookingService } from "../public-booking.service";

// Monday 10:00 in Buenos Aires. Each case injects its own time before the slot.
const STARTS = new Date("2026-11-09T13:00:00Z");
const MINUTE = 60_000;

const profile = (deposit: {
  depositAmount: number | null;
  depositMode?: "off" | "transfer";
}) => ({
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
    depositMode: "transfer",
    ...deposit,
  },
  account: {
    timezone: "America/Argentina/Buenos_Aires",
    slotStepMin: 30,
    holdMinutes: 30,
    locationName: null,
    locationAddress: null,
    city: null,
    province: null,
    accessStatus: "active",
    accessUntil: new Date("2026-12-31T00:00:00Z"),
    plan: "pro",
  },
});

const setup = (
  deposit: { depositAmount: number | null; depositMode?: "off" | "transfer" },
  lead = 180,
) => {
  const now = new Date(STARTS.getTime() - lead * MINUTE);
  const currentProfile = profile(deposit);
  const repository = {
    findProfile: vi.fn().mockResolvedValue(currentProfile),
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
    findActiveSlotBooking: vi.fn().mockResolvedValue(null),
    insertWithPhoneLimit: vi.fn().mockResolvedValue({ id: "bk_1" }),
  };
  const service = createPublicBookingService({
    repository: repository as never,
    phoneVerification: verifiedPhonePort(),
    now: () => now,
    generateToken: () => "token-token-token-token-token-token-1234",
    notifyBarber: vi.fn().mockResolvedValue(undefined),
    recordNotice: vi.fn().mockResolvedValue(undefined),
  });
  const book = (startsAt = STARTS) =>
    service.create({
      slug: "ana",
      serviceId: "svc_1",
      startsAt,
      clientName: "Juli",
      clientPhone: "5492984111222",
      proofToken: "valid",
    });
  const inserted = (index = 0) =>
    repository.insertWithPhoneLimit.mock.calls[index]?.[2] as Record<
      string,
      unknown
    >;
  return { book, inserted, now, account: currentProfile.account, repository };
};

describe("public booking with a deposit (S5)", () => {
  it("starts pending, holds the slot for the account's minutes and keeps the amount", async () => {
    const { book, inserted, now } = setup({ depositAmount: 5000 });

    const result = await book();

    expect(inserted()).toMatchObject({
      status: "pending_deposit",
      holdExpiresAt: new Date(now.getTime() + 30 * MINUTE),
      depositAmount: 5000,
      // Where the money goes is fixed at booking time, like the amount.
      depositAlias: "ana.unas",
    });
    expect(result.deposit).toEqual({
      amount: 5000,
      alias: "ana.unas",
      holdExpiresAt: new Date(now.getTime() + 30 * MINUTE),
    });
  });

  it.each([
    [40, 20],
    [12, 6],
    [10, 5],
  ])(
    "gives a slot %i minutes away a %i-minute deposit deadline",
    async (lead, minutes) => {
      const { book, now } = setup({ depositAmount: 5000 }, lead);
      await expect(book()).resolves.toMatchObject({
        deposit: { holdExpiresAt: new Date(now.getTime() + minutes * MINUTE) },
      });
    },
  );

  it("refuses a deposit slot less than ten minutes away before inserting", async () => {
    const { book, inserted } = setup({ depositAmount: 5000 }, 8);
    await expect(book()).rejects.toMatchObject({
      code: "UNPROCESSABLE_CONTENT",
      message:
        "Este turno es muy pronto para reservar online, escribile directamente a Ana",
    });
    expect(inserted()).toBeUndefined();
  });

  it("stores the same start time used to calculate an exactly ten-minute hold", async () => {
    const { book, inserted, now } = setup({ depositAmount: 5000 }, 20);

    await book();

    expect(inserted()).toMatchObject({
      createdAt: now,
      holdExpiresAt: new Date(now.getTime() + 10 * MINUTE),
    });
  });

  it("keeps the slot conflict when a near-term deposit slot was taken", async () => {
    const { book, inserted, repository } = setup({ depositAmount: 5000 }, 8);
    repository.listBookings.mockResolvedValue([
      {
        booking: {
          id: "existing",
          startsAt: STARTS,
          endsAt: new Date(STARTS.getTime() + 60 * MINUTE),
          status: "confirmed",
          holdExpiresAt: null,
        },
      },
    ]);

    await expect(book()).rejects.toMatchObject({ code: "CONFLICT" });
    expect(inserted()).toBeUndefined();
  });

  it("applies a longer configured hold to new bookings without changing stored deadlines", async () => {
    const { account, book, inserted, now } = setup({ depositAmount: 5000 });
    await book();
    account.holdMinutes = 60;
    await book(new Date(STARTS.getTime() + 60 * MINUTE));
    expect(inserted(0).holdExpiresAt).toEqual(
      new Date(now.getTime() + 30 * MINUTE),
    );
    expect(inserted(1).holdExpiresAt).toEqual(
      new Date(now.getTime() + 60 * MINUTE),
    );
  });

  it("confirms right away when the professional asks for no deposit", async () => {
    const { book, inserted } = setup({ depositAmount: null }, 8);

    const result = await book();

    expect(inserted()).toMatchObject({
      status: "confirmed",
      holdExpiresAt: null,
      depositAmount: null,
    });
    expect(result.deposit).toBeNull();
  });

  it("confirms right away when the professional turned deposits off, even with an amount and alias", async () => {
    const { book, inserted } = setup(
      { depositAmount: 5000, depositMode: "off" },
      180,
    );

    const result = await book();

    expect(inserted()).toMatchObject({
      status: "confirmed",
      holdExpiresAt: null,
      depositAmount: null,
    });
    expect(result.deposit).toBeNull();
  });
});
