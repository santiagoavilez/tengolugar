import { TRPCError } from "@trpc/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ScheduleConflictError } from "@acme/db";

import { verifiedPhonePort } from "../../../testing/phone-verification-port-fake";
import { PhoneLimitError } from "../public-booking.repository";
import { createPublicBookingService } from "../public-booking.service";

// Thursday 2026-11-05 09:00 in Buenos Aires (UTC-3, no DST).
const NOW = new Date("2026-11-05T12:00:00Z");
const MONDAY = "2026-11-09";
const z = (hhmm: string, day = "09") => new Date(`2026-11-${day}T${hhmm}:00Z`);
const iso = (d: Date) => d.toISOString();

const PROFILE = {
  professional: {
    id: "pro_1",
    accountId: "acc_1",
    name: "Manuel Pérez",
    slug: "manuel",
    whatsapp: "5492984123456",
    photoPublicId: "photo_1",
    bio: "Cortes clásicos",
    minLeadMinutes: 30,
    clerkUserId: "user_manuel",
  },
  account: {
    timezone: "America/Argentina/Buenos_Aires",
    slotStepMin: 30,
    locationName: "Barbería Centro",
    locationAddress: "Roca 123",
    city: "General Roca",
    province: "Río Negro",
    accessStatus: "active",
    accessUntil: new Date("2026-12-31T00:00:00Z"),
    plan: "basico",
  },
};
// Suspended: expired whatever `accessUntil` says.
const EXPIRED_PROFILE = {
  ...PROFILE,
  account: { ...PROFILE.account, accessStatus: "suspended" },
};
const SERVICE = {
  id: "svc_1",
  name: "Corte",
  durationMin: 30,
  price: 8000,
  isActive: true,
};
const SHIFT = { dayOfWeek: 1, startMinute: 540, endMinute: 780 }; // 09:00-13:00 local = 12:00Z-16:00Z

const rejects = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(TRPCError);
  return error as TRPCError;
};

const createTestService = () => {
  const phoneVerification = verifiedPhonePort();
  const repository = {
    listActiveSlugs: vi.fn(),
    findProfile: vi.fn(),
    listActiveServices: vi.fn(),
    findService: vi.fn(),
    listWeekly: vi.fn(),
    listWeek: vi.fn(),
    listPhotos: vi.fn(),
    listExceptions: vi.fn(),
    listBookings: vi.fn(),
    insertWithPhoneLimit: vi.fn(),
    findActiveSlotBooking: vi.fn().mockResolvedValue(null),
    findByToken: vi.fn(),
    markCancelledByClient: vi.fn(),
    replaceBooking: vi.fn(),
    recordDepositProof: vi.fn(),
    recordLateDepositProof: vi.fn(),
  };
  const notifyBarber = vi.fn().mockResolvedValue(undefined);
  const recordNotice = vi.fn().mockResolvedValue(undefined);
  const waitlist = {
    onSlotFreed: vi.fn().mockResolvedValue(undefined),
    onBooked: vi.fn().mockResolvedValue(undefined),
  };
  const service = createPublicBookingService({
    phoneVerification,
    repository,
    now: () => NOW,
    generateToken: () => "token-token-token-token-token-token-1234",
    notifyBarber,
    recordNotice,
    waitlist,
  });
  repository.findProfile.mockResolvedValue(PROFILE);
  repository.findService.mockResolvedValue(SERVICE);
  repository.listWeekly.mockResolvedValue([SHIFT]);
  repository.listWeek.mockResolvedValue([SHIFT]);
  repository.listPhotos.mockResolvedValue([
    { id: "ph_1", publicId: "dev/professionals/user_manuel/gallery/a" },
  ]);
  repository.listExceptions.mockResolvedValue([]);
  repository.listBookings.mockResolvedValue([]);
  repository.insertWithPhoneLimit.mockImplementation(
    (_a: string, _p: string, data: object) =>
      Promise.resolve({ id: "bk_1", ...data }),
  );
  return {
    service,
    repository,
    notifyBarber,
    recordNotice,
    waitlist,
    phoneVerification,
  };
};

describe("BOOK-002: public past-date guard", () => {
  // Open all day with no lead time, so the clock is the only thing that can
  // refuse a start: the control case below books the same grid 30 min ahead.
  const setup = () => {
    const t = createTestService();
    t.repository.findProfile.mockResolvedValue({
      ...PROFILE,
      professional: { ...PROFILE.professional, minLeadMinutes: 0 },
    });
    t.repository.listWeekly.mockResolvedValue([
      { dayOfWeek: 4, startMinute: 0, endMinute: 1440 },
      { dayOfWeek: 3, startMinute: 0, endMinute: 1440 },
    ]);
    return t;
  };
  const create = (service: ReturnType<typeof setup>["service"], ms: number) =>
    service.create({
      slug: "manuel",
      serviceId: SERVICE.id,
      startsAt: new Date(NOW.getTime() + ms),
      clientName: "Juan",
      clientPhone: "5492984123456",
      proofToken: "proof",
    });

  it("refuses a start on a past day with the date-range error", async () => {
    const { service, repository } = setup();
    await expect(create(service, -86_400_000)).rejects.toMatchObject({
      code: "BAD_REQUEST",
      message: "Elegí una fecha entre hoy y los próximos 60 días",
    });
    expect(repository.insertWithPhoneLimit).not.toHaveBeenCalled();
  });

  it("refuses a start earlier today that the same grid would offer later", async () => {
    const { service, repository } = setup();
    await expect(create(service, -30 * 60_000)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Ese horario ya no está disponible. Elegí otro.",
    });
    expect(repository.insertWithPhoneLimit).not.toHaveBeenCalled();

    await create(service, 30 * 60_000);
    expect(repository.insertWithPhoneLimit).toHaveBeenCalledOnce();
  });
});

describe("public booking service: profile", () => {
  beforeEach(() => vi.resetAllMocks());

  it("returns only public fields and the active services", async () => {
    const { service, repository } = createTestService();
    repository.listActiveServices.mockResolvedValue([
      { id: "svc_1", name: "Corte", durationMin: 30, price: 8000 },
    ]);

    const profile = await service.profile("manuel");

    expect(repository.listActiveServices).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
    );
    expect(profile).toEqual({
      name: "Manuel Pérez",
      slug: "manuel",
      photoPublicId: "photo_1",
      bio: "Cortes clásicos",
      whatsapp: "5492984123456",
      locationName: "Barbería Centro",
      locationAddress: "Roca 123",
      city: "General Roca",
      province: "Río Negro",
      timezone: "America/Argentina/Buenos_Aires",
      isDemo: false,
      available: true,
      phoneCodeRequired: true,
      services: [{ id: "svc_1", name: "Corte", durationMin: 30, price: 8000 }],
      hours: [SHIFT],
      photos: ["dev/professionals/user_manuel/gallery/a"],
      // Thursday 09:00 and only Monday hours: opens Monday 09:00 local.
      status: { open: false, opensAt: z("12:00") },
    });
  });

  it("computes the status from the week and the next eight days of exceptions", async () => {
    const { service, repository } = createTestService();
    repository.listActiveServices.mockResolvedValue([]);
    repository.listWeek.mockResolvedValue([
      { dayOfWeek: 4, startMinute: 480, endMinute: 1200 },
    ]);
    repository.listExceptions.mockResolvedValue([
      { startsAt: z("11:00", "05"), endsAt: z("13:00", "05") },
    ]);

    const profile = await service.profile("manuel");

    expect(repository.listWeek).toHaveBeenCalledWith("acc_1", "pro_1");
    expect(repository.listExceptions).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      NOW,
      new Date("2026-11-13T12:00:00Z"),
    );
    // 09:00 local is inside a break (08:00-10:00 local): reopens at 10:00.
    expect(profile.status).toEqual({ open: false, opensAt: z("13:00", "05") });
  });

  it("marks the demo barber's page, and only it", async () => {
    const repository = {
      listActiveSlugs: vi.fn(),
      findProfile: vi.fn().mockResolvedValue(PROFILE),
      listActiveServices: vi.fn().mockResolvedValue([]),
      listWeek: vi.fn().mockResolvedValue([]),
      listPhotos: vi.fn().mockResolvedValue([]),
      listExceptions: vi.fn().mockResolvedValue([]),
    };
    const service = createPublicBookingService({
      phoneVerification: verifiedPhonePort(),
      repository: repository as any,
      isDemoUser: (id) => id === "user_manuel",
    });

    expect((await service.profile("manuel")).isDemo).toBe(true);
  });

  it("is NOT_FOUND for an unknown or inactive barber", async () => {
    const { service, repository } = createTestService();
    repository.findProfile.mockResolvedValue(null);
    const error = await rejects(service.profile("nadie"));
    expect(error.code).toBe("NOT_FOUND");
    expect(error.message).toBe("No encontramos a este profesional");
  });
});

describe("public booking service: slots", () => {
  beforeEach(() => vi.resetAllMocks());

  it("computes the free starts with the engine from the day's data", async () => {
    const { service, repository } = createTestService();

    const result = await service.slots("manuel", "svc_1", MONDAY);

    expect(repository.listWeekly).toHaveBeenCalledWith("acc_1", "pro_1", 1);
    expect(result.timezone).toBe(PROFILE.account.timezone);
    expect(result.slots.map((s) => iso(s.startsAt))).toEqual([
      "2026-11-09T12:00:00.000Z",
      "2026-11-09T12:30:00.000Z",
      "2026-11-09T13:00:00.000Z",
      "2026-11-09T13:30:00.000Z",
      "2026-11-09T14:00:00.000Z",
      "2026-11-09T14:30:00.000Z",
      "2026-11-09T15:00:00.000Z",
      "2026-11-09T15:30:00.000Z",
    ]);
  });

  it("drops starts blocked by a booking or an exception", async () => {
    const { service, repository } = createTestService();
    repository.listBookings.mockResolvedValue([
      {
        booking: {
          status: "confirmed",
          holdExpiresAt: null,
          startsAt: z("12:00"),
          endsAt: z("13:00"),
        },
      },
    ]);
    repository.listExceptions.mockResolvedValue([
      { startsAt: z("14:00"), endsAt: z("15:00") },
    ]);

    const { slots } = await service.slots("manuel", "svc_1", MONDAY);

    expect(slots.map((s) => iso(s.startsAt))).toEqual([
      "2026-11-09T13:00:00.000Z",
      "2026-11-09T13:30:00.000Z",
      "2026-11-09T15:00:00.000Z",
      "2026-11-09T15:30:00.000Z",
    ]);
  });

  it("respects the lead time of today", async () => {
    const { service, repository } = createTestService();
    // Today is Thursday (4): open 09:00-13:00 local, now 09:00 + 30 min lead.
    repository.listWeekly.mockResolvedValue([{ ...SHIFT, dayOfWeek: 4 }]);
    const { slots } = await service.slots("manuel", "svc_1", "2026-11-05");
    expect(slots.map((s) => iso(s.startsAt))[0]).toBe(
      "2026-11-05T12:30:00.000Z",
    );
  });

  it("accepts today and today + 60 days, refuses yesterday and today + 61", async () => {
    const { service } = createTestService();
    await expect(
      service.slots("manuel", "svc_1", "2026-11-05"),
    ).resolves.toBeDefined();
    await expect(
      service.slots("manuel", "svc_1", "2027-01-04"),
    ).resolves.toBeDefined();
    for (const date of ["2026-11-04", "2027-01-05"]) {
      const error = await rejects(service.slots("manuel", "svc_1", date));
      expect(error.code).toBe("BAD_REQUEST");
    }
  });

  it("rejects an inactive or foreign service", async () => {
    const { service, repository } = createTestService();
    repository.findService.mockResolvedValue({ ...SERVICE, isActive: false });
    expect((await rejects(service.slots("manuel", "svc_1", MONDAY))).code).toBe(
      "NOT_FOUND",
    );
    repository.findService.mockResolvedValue(null);
    expect((await rejects(service.slots("manuel", "svc_1", MONDAY))).code).toBe(
      "NOT_FOUND",
    );
    expect(repository.findService).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "svc_1",
    );
  });
});

describe("public booking service: create", () => {
  beforeEach(() => vi.resetAllMocks());

  const input = {
    slug: "manuel",
    serviceId: "svc_1",
    startsAt: z("13:00"),
    clientName: "Juan",
    clientPhone: "5492984111222",
  };

  it("maps an exception committed after the availability read to a Spanish conflict", async () => {
    const { service, repository, notifyBarber } = createTestService();
    repository.insertWithPhoneLimit.mockRejectedValue(
      new ScheduleConflictError(),
    );
    await expect(service.create(input)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Ese horario se acaba de ocupar. Elegí otro.",
    });
    expect(notifyBarber).not.toHaveBeenCalled();
  });

  it("returns the existing token for a proven phone retry without repeating side effects", async () => {
    const { service, repository, notifyBarber, recordNotice, waitlist } =
      createTestService();
    const existing = {
      accessToken: "existing-private-token",
      startsAt: input.startsAt,
      endsAt: z("14:00"),
    };
    repository.listBookings.mockResolvedValue([
      { booking: { ...existing, status: "confirmed", holdExpiresAt: null } },
    ]);
    repository.findActiveSlotBooking.mockResolvedValue(existing);

    await expect(
      service.create({ ...input, proofToken: "valid" }),
    ).resolves.toEqual({
      ...existing,
      serviceName: SERVICE.name,
      deposit: null,
    });
    expect(repository.findActiveSlotBooking).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      input.startsAt,
      input.serviceId,
      input.clientPhone,
      NOW,
    );
    expect(repository.insertWithPhoneLimit).not.toHaveBeenCalled();
    expect(notifyBarber).not.toHaveBeenCalled();
    expect(recordNotice).not.toHaveBeenCalled();
    expect(waitlist.onBooked).not.toHaveBeenCalled();
  });

  it("refuses missing, expired and other-account proofs before creating or holding a slot", async () => {
    const { service, repository, phoneVerification } = createTestService();
    phoneVerification.isVerified.mockResolvedValue(false);
    for (const proofToken of [undefined, "expired", "other-account"]) {
      await expect(
        service.create({ ...input, proofToken }),
      ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    }
    expect(repository.insertWithPhoneLimit).not.toHaveBeenCalled();
    expect(repository.listBookings).not.toHaveBeenCalled();
    expect(repository.findActiveSlotBooking).not.toHaveBeenCalled();
    expect(phoneVerification.isVerified).toHaveBeenLastCalledWith(
      "acc_1",
      input.clientPhone,
      "other-account",
    );
  });

  it.each([false, true])(
    "never recovers a token when code verification is bypassed (demo: %s)",
    async (isDemo) => {
      const { repository, phoneVerification } = createTestService();
      repository.listBookings.mockResolvedValue([
        {
          booking: {
            startsAt: input.startsAt,
            endsAt: z("13:30"),
            status: "confirmed",
            holdExpiresAt: null,
          },
        },
      ]);
      repository.findActiveSlotBooking.mockResolvedValue({
        accessToken: "private-token",
        startsAt: input.startsAt,
        endsAt: z("13:30"),
      });
      const service = createPublicBookingService({
        repository,
        phoneVerification,
        now: () => NOW,
        requirePhoneCode: isDemo,
        isDemoUser: () => isDemo,
      });

      await expect(service.create(input)).rejects.toMatchObject({
        code: "CONFLICT",
        message: "Ese horario ya no está disponible. Elegí otro.",
      });
      expect(phoneVerification.isVerified).not.toHaveBeenCalled();
      expect(repository.findActiveSlotBooking).not.toHaveBeenCalled();
      repository.listBookings.mockResolvedValue([]);
      repository.insertWithPhoneLimit.mockRejectedValue({ code: "23P01" });
      await expect(service.create(input)).rejects.toMatchObject({
        code: "CONFLICT",
        message: "Ese horario se acaba de ocupar. Elegí otro.",
      });
      expect(repository.findActiveSlotBooking).not.toHaveBeenCalled();
    },
  );

  it("keeps the slot conflict for a different proven phone", async () => {
    const { service, repository } = createTestService();
    repository.listBookings.mockResolvedValue([
      {
        booking: {
          startsAt: input.startsAt,
          endsAt: z("13:30"),
          status: "confirmed",
          holdExpiresAt: null,
          clientPhone: "5492984999999",
        },
      },
    ]);

    await expect(service.create(input)).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Ese horario ya no está disponible. Elegí otro.",
    });
    expect(repository.findActiveSlotBooking).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      input.startsAt,
      input.serviceId,
      input.clientPhone,
      NOW,
    );
    expect(repository.insertWithPhoneLimit).not.toHaveBeenCalled();
  });

  it("recovers the proven phone's existing token after an exclusion race without repeating side effects", async () => {
    const { service, repository, notifyBarber, recordNotice, waitlist } =
      createTestService();
    const existing = {
      accessToken: "raced-private-token",
      startsAt: input.startsAt,
      endsAt: z("14:00"),
    };
    repository.insertWithPhoneLimit.mockRejectedValue({ code: "23P01" });
    repository.findActiveSlotBooking.mockResolvedValue(existing);

    await expect(service.create(input)).resolves.toEqual({
      ...existing,
      serviceName: SERVICE.name,
      deposit: null,
    });
    expect(repository.findActiveSlotBooking).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      input.startsAt,
      input.serviceId,
      input.clientPhone,
      NOW,
    );
    expect(notifyBarber).not.toHaveBeenCalled();
    expect(recordNotice).not.toHaveBeenCalled();
    expect(waitlist.onBooked).not.toHaveBeenCalled();
  });

  it("resolves the account from the slug for code requests and verification", async () => {
    const { service, phoneVerification } = createTestService();
    await service.requestCode({
      slug: "manuel",
      clientPhone: input.clientPhone,
    });
    await service.verifyCode({
      slug: "manuel",
      clientPhone: input.clientPhone,
      code: "123456",
    });
    expect(phoneVerification.requestCode).toHaveBeenCalledWith(
      "acc_1",
      input.clientPhone,
    );
    expect(phoneVerification.verifyCode).toHaveBeenCalledWith(
      "acc_1",
      input.clientPhone,
      "123456",
    );
  });

  it("skips proof and paid messages only for the server-resolved demo user", async () => {
    const { repository, phoneVerification } = createTestService();
    phoneVerification.isVerified.mockResolvedValue(false);
    const service = createPublicBookingService({
      repository,
      phoneVerification,
      now: () => NOW,
      isDemoUser: (id) => id === "user_manuel",
    });
    await service.requestCode({
      slug: "manuel",
      clientPhone: input.clientPhone,
    });
    await service.create(input);
    expect(phoneVerification.requestCode).not.toHaveBeenCalled();
    expect(phoneVerification.isVerified).not.toHaveBeenCalled();
    expect(repository.insertWithPhoneLimit).toHaveBeenCalled();
  });

  it("books without a proof and tells the page so while the WhatsApp code is off", async () => {
    const { repository, phoneVerification } = createTestService();
    phoneVerification.isVerified.mockResolvedValue(false);
    const service = createPublicBookingService({
      repository,
      phoneVerification,
      now: () => NOW,
      requirePhoneCode: false,
    });
    expect((await service.profile("manuel")).phoneCodeRequired).toBe(false);
    await service.create(input);
    expect(phoneVerification.isVerified).not.toHaveBeenCalled();
    expect(repository.insertWithPhoneLimit).toHaveBeenCalled();
  });

  it("asks no code and sends nothing once the plan's WhatsApp messages run out", async () => {
    const { repository, phoneVerification } = createTestService();
    const whatsappBudget = vi.fn().mockResolvedValue(false);
    const service = createPublicBookingService({
      repository,
      phoneVerification,
      now: () => NOW,
      whatsappBudget,
    });
    expect((await service.profile("manuel")).phoneCodeRequired).toBe(false);
    // The page loaded while messages were left: it must not wait for a code.
    await expect(
      service.requestCode({ slug: "manuel", clientPhone: "5492984123456" }),
    ).resolves.toEqual({ codeRequired: false });
    await service.create(input);
    expect(whatsappBudget).toHaveBeenCalledWith("acc_1", "basico", NOW);
    expect(phoneVerification.requestCode).not.toHaveBeenCalled();
    expect(phoneVerification.isVerified).not.toHaveBeenCalled();
    expect(repository.insertWithPhoneLimit).toHaveBeenCalled();
  });

  it("asks for the code while the plan still has WhatsApp messages", async () => {
    const { repository, phoneVerification } = createTestService();
    const service = createPublicBookingService({
      repository,
      phoneVerification,
      now: () => NOW,
      whatsappBudget: vi.fn().mockResolvedValue(true),
    });
    expect((await service.profile("manuel")).phoneCodeRequired).toBe(true);
    phoneVerification.requestCode.mockResolvedValue({ expiresAt: NOW });
    await expect(
      service.requestCode({ slug: "manuel", clientPhone: "5492984123456" }),
    ).resolves.toEqual({ codeRequired: true, expiresAt: NOW });
    expect(phoneVerification.requestCode).toHaveBeenCalledWith(
      "acc_1",
      "5492984123456",
    );
  });

  it("recovers a proven phone's own booking even after the last message was spent", async () => {
    const { repository, phoneVerification } = createTestService();
    phoneVerification.isVerified.mockResolvedValue(true);
    const service = createPublicBookingService({
      repository,
      phoneVerification,
      now: () => NOW,
      whatsappBudget: vi.fn().mockResolvedValue(false),
    });
    const existing = {
      accessToken: "existing-private-token",
      startsAt: input.startsAt,
      endsAt: z("14:00"),
    };
    // The first attempt committed; its response was lost.
    repository.listBookings.mockResolvedValue([
      { booking: { ...existing, status: "confirmed", holdExpiresAt: null } },
    ]);
    repository.findActiveSlotBooking.mockResolvedValue(existing);

    await expect(
      service.create({ ...input, proofToken: "valid" }),
    ).resolves.toMatchObject({ accessToken: "existing-private-token" });
    expect(phoneVerification.isVerified).toHaveBeenCalledWith(
      "acc_1",
      input.clientPhone,
      "valid",
    );
  });

  it("never asks the demo barber's clients for a code", async () => {
    const { repository, phoneVerification } = createTestService();
    const service = createPublicBookingService({
      repository,
      phoneVerification,
      now: () => NOW,
      isDemoUser: (id) => id === "user_manuel",
    });
    expect((await service.profile("manuel")).phoneCodeRequired).toBe(false);
  });

  it("retains the two-booking phone cap and slot conflicts after verification", async () => {
    const { service, repository, phoneVerification } = createTestService();
    await service.create({ ...input, proofToken: "valid" });
    expect(phoneVerification.isVerified).toHaveBeenCalledWith(
      "acc_1",
      input.clientPhone,
      "valid",
    );
    expect(repository.insertWithPhoneLimit.mock.calls[0]?.[4]).toBe(2);
    repository.insertWithPhoneLimit.mockRejectedValueOnce(
      new PhoneLimitError(),
    );
    await expect(
      service.create({ ...input, proofToken: "valid" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    repository.listBookings.mockResolvedValue([
      {
        booking: {
          status: "confirmed",
          holdExpiresAt: null,
          startsAt: input.startsAt,
          endsAt: z("13:30"),
        },
      },
    ]);
    await expect(
      service.create({ ...input, proofToken: "valid" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("books a free slot as confirmed, anonymous, with an unguessable token", async () => {
    const { service, repository, notifyBarber, recordNotice, waitlist } =
      createTestService();

    const result = await service.create(input);

    expect(repository.insertWithPhoneLimit).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      {
        kind: "appointment",
        status: "confirmed",
        holdExpiresAt: null,
        depositAmount: null,
        depositAlias: null,
        serviceId: "svc_1",
        startsAt: z("13:00"),
        endsAt: z("13:30"),
        clientName: "Juan",
        clientPhone: "5492984111222",
        locationName: "Barbería Centro",
        locationAddress: "Roca 123",
        price: 8000,
        createdBy: null,
        accessToken: "token-token-token-token-token-token-1234",
      },
      NOW,
      2,
    );
    expect(result).toEqual({
      accessToken: "token-token-token-token-token-token-1234",
      startsAt: z("13:00"),
      endsAt: z("13:30"),
      serviceName: "Corte",
      deposit: null,
    });
    expect(repository.findActiveSlotBooking).not.toHaveBeenCalled();
    expect(notifyBarber).toHaveBeenCalledTimes(1);
    expect(recordNotice).toHaveBeenCalledTimes(1);
    expect(waitlist.onBooked).toHaveBeenCalledExactlyOnceWith(
      "pro_1",
      input.clientPhone,
      "acc_1",
    );
  });

  it("tells the barber about the new booking, linking to that day", async () => {
    const { service, notifyBarber } = createTestService();

    await service.create(input);

    expect(notifyBarber).toHaveBeenCalledWith("acc_1", "pro_1", {
      title: "Nuevo turno",
      body: "Juan · Corte · lun 9/11 10:00",
      url: "/agenda?fecha=2026-11-09",
    });
  });

  it("keeps the new booking in the barber's history before pushing it", async () => {
    const { service, notifyBarber, recordNotice } = createTestService();

    await service.create(input);

    expect(recordNotice).toHaveBeenCalledWith("acc_1", "pro_1", {
      kind: "booking_created",
      title: "Nuevo turno",
      body: "Juan · Corte · lun 9/11 10:00",
      url: "/agenda?fecha=2026-11-09",
    });
    expect(recordNotice.mock.invocationCallOrder[0]).toBeLessThan(
      notifyBarber.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it("books and still pushes when keeping the history fails", async () => {
    const { service, notifyBarber, recordNotice } = createTestService();
    recordNotice.mockRejectedValue(
      new Error("db failed for synthetic customer 5491155501234"),
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);

    await expect(service.create(input)).resolves.toMatchObject({
      serviceName: "Corte",
    });
    expect(notifyBarber).toHaveBeenCalled();
    expect(log).toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith("Barber notice not kept in history", {
      kind: "booking_created",
      error: "Error",
    });
    log.mockRestore();
  });

  it("books even when telling the barber fails", async () => {
    const { service, notifyBarber } = createTestService();
    notifyBarber.mockRejectedValue(new Error("push down"));

    await expect(service.create(input)).resolves.toMatchObject({
      serviceName: "Corte",
    });
  });

  it("answers the visitor in bounded time even when the notice hangs", async () => {
    const { repository } = createTestService();
    const service = createPublicBookingService({
      phoneVerification: verifiedPhonePort(),
      repository,
      now: () => NOW,
      notifyBarber: () => new Promise(() => undefined),
      notifyTimeoutMs: 10,
    });

    await expect(service.create(input)).resolves.toMatchObject({
      serviceName: "Corte",
    });
  });

  it("tells the barber nothing when the booking is refused", async () => {
    const { service, repository, notifyBarber, recordNotice } =
      createTestService();
    repository.insertWithPhoneLimit.mockRejectedValue(new PhoneLimitError());

    await expect(service.create(input)).rejects.toBeInstanceOf(TRPCError);
    expect(notifyBarber).not.toHaveBeenCalled();
    expect(recordNotice).not.toHaveBeenCalled();
  });

  it("generates a 32-byte base64url token by default", async () => {
    const { repository } = createTestService();
    const service = createPublicBookingService({
      phoneVerification: verifiedPhonePort(),
      repository,
      now: () => NOW,
    });
    const { accessToken } = await service.create(input);
    expect(accessToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("re-validates the start against the engine and never inserts a non-slot", async () => {
    const { service, repository } = createTestService();
    // Off the grid, outside the shift, and an already booked start.
    repository.listBookings.mockResolvedValue([
      {
        booking: {
          status: "confirmed",
          holdExpiresAt: null,
          startsAt: z("13:00"),
          endsAt: z("13:30"),
        },
      },
    ]);
    for (const startsAt of [z("13:10"), z("17:00"), z("13:00")]) {
      const error = await rejects(service.create({ ...input, startsAt }));
      expect(error.code).toBe("CONFLICT");
    }
    expect(repository.insertWithPhoneLimit).not.toHaveBeenCalled();
  });

  it("rejects a start in the past or beyond 60 days", async () => {
    const { service, repository } = createTestService();
    for (const startsAt of [
      z("12:00", "01"),
      new Date("2027-02-01T12:00:00Z"),
    ]) {
      const error = await rejects(service.create({ ...input, startsAt }));
      expect(error.code).toBe("BAD_REQUEST");
    }
    expect(repository.insertWithPhoneLimit).not.toHaveBeenCalled();
  });

  it("maps an exclusion violation to a conflict", async () => {
    const { service, repository } = createTestService();
    repository.insertWithPhoneLimit.mockRejectedValue({ code: "23P01" });
    const error = await rejects(service.create(input));
    expect(error.code).toBe("CONFLICT");
    expect(error.message).toBe("Ese horario se acaba de ocupar. Elegí otro.");
  });

  it("limits the same phone to 2 upcoming bookings with that barber", async () => {
    const { service, repository } = createTestService();
    repository.insertWithPhoneLimit.mockRejectedValue(new PhoneLimitError());
    const error = await rejects(service.create(input));
    expect(error.code).toBe("BAD_REQUEST");
    expect(error.message).toBe(
      "Ya tenés turnos reservados con este profesional",
    );
  });

  it("rejects an unknown barber and an inactive service", async () => {
    const { service, repository } = createTestService();
    repository.findService.mockResolvedValue({ ...SERVICE, isActive: false });
    expect((await rejects(service.create(input))).code).toBe("NOT_FOUND");
    repository.findProfile.mockResolvedValue(null);
    expect((await rejects(service.create(input))).code).toBe("NOT_FOUND");
    expect(repository.insertWithPhoneLimit).not.toHaveBeenCalled();
  });
});

describe("PhoneLimitError", () => {
  it("names itself, so an uncaught one is readable in the logs", () => {
    const error = new PhoneLimitError();
    expect(error.name).toBe("PhoneLimitError");
    expect(error.message).toMatch(/upcoming bookings/);
  });
});

describe("public booking service: get and cancel", () => {
  beforeEach(() => vi.resetAllMocks());

  const row = (over: Record<string, unknown> = {}) => ({
    booking: {
      id: "bk_1",
      accountId: "acc_1",
      professionalId: "pro_1",
      status: "confirmed",
      startsAt: z("13:00"),
      endsAt: z("13:30"),
      clientName: "Juan",
      clientPhone: "5492984111222",
      locationName: "Barbería Centro",
      locationAddress: "Roca 123",
      accessToken: "secret",
      depositProofPublicId: "proof",
      depositAlias: "ana.unas",
      ...over,
    },
    service: { name: "Corte", durationMin: 30, price: 8000 },
    professional: {
      name: "Manuel Pérez",
      slug: "manuel",
      photoPublicId: "photo_1",
      whatsapp: "5492984123456",
    },
    professionalClerkUserId: "user_manuel",
    cancellationWindowHours: 0,
    timezone: "America/Argentina/Buenos_Aires",
  });

  it("get returns the public view of that one booking, without phone or token", async () => {
    const { service, repository } = createTestService();
    repository.findByToken.mockResolvedValue(row());

    const view = await service.get("t");

    expect(repository.findByToken).toHaveBeenCalledWith("t");
    expect(view).toEqual({
      status: "confirmed",
      hasDepositProof: true,
      startsAt: z("13:00"),
      endsAt: z("13:30"),
      clientName: "Juan",
      locationName: "Barbería Centro",
      locationAddress: "Roca 123",
      timezone: "America/Argentina/Buenos_Aires",
      service: { name: "Corte", durationMin: 30, price: 8000 },
      professional: {
        name: "Manuel Pérez",
        slug: "manuel",
        photoPublicId: "photo_1",
        whatsapp: "5492984123456",
      },
      canCancel: true,
      isUpcoming: true,
      canReschedule: true,
      cancellationWindowHours: 0,
      isDemo: false,
      deposit: null,
    });
  });

  it("projects only pending deposit details and keeps expired holds visible", async () => {
    const { service, repository } = createTestService();
    repository.findByToken
      .mockResolvedValueOnce(
        row({
          status: "pending_deposit",
          depositAmount: 5000,
          holdExpiresAt: NOW,
        }),
      )
      .mockResolvedValueOnce(
        row({
          status: "pending_deposit",
          depositAmount: 5000,
          holdExpiresAt: null,
          depositProofUploadedAt: NOW,
        }),
      )
      .mockResolvedValueOnce(
        row({
          status: "cancelled",
          depositAmount: 5000,
          holdExpiresAt: NOW,
          cancelledAt: z("12:00"),
          cancelledBy: null,
        }),
      )
      .mockResolvedValueOnce(
        row({
          status: "expired",
          depositAmount: 5000,
          holdExpiresAt: NOW,
        }),
      );

    const expired = await service.get("t");
    expect(expired.deposit).toEqual({
      amount: 5000,
      alias: "ana.unas",
      holdExpiresAt: NOW,
      proofUploaded: false,
      // The server's clock, so the page can correct a skewed device clock.
      serverNow: NOW,
    });
    expect(expired).toMatchObject({
      depositExpired: true,
      lateDeposit: "upload",
      isUpcoming: false,
      canCancel: false,
    });
    expect(expired).not.toHaveProperty("depositProofPublicId");
    expect(expired).not.toHaveProperty("accountId");
    expect(expired).not.toHaveProperty("clientPhone");
    expect(await service.get("t")).toMatchObject({
      deposit: {
        amount: 5000,
        alias: "ana.unas",
        holdExpiresAt: null,
        proofUploaded: true,
      },
      isUpcoming: true,
    });
    expect(await service.get("t")).toMatchObject({
      deposit: null,
      depositExpired: true,
      isUpcoming: false,
    });
    expect(await service.get("t")).toMatchObject({
      status: "expired",
      deposit: { amount: 5000, proofUploaded: false },
      depositExpired: true,
      lateDeposit: "upload",
      canCancel: false,
    });
  });

  it("shows the alias stored on the booking, not the professional's current one", async () => {
    const { service, repository } = createTestService();
    repository.findByToken.mockResolvedValue({
      ...row({
        status: "pending_deposit",
        depositAmount: 5000,
        depositAlias: "alias.viejo",
        holdExpiresAt: z("13:00"),
      }),
      // A stale field from the live profile must never reach the client.
      transferAlias: "alias.nuevo",
    });

    expect((await service.get("t")).deposit).toMatchObject({
      alias: "alias.viejo",
    });
  });

  it("falls back to the professional's alias for a booking stored without one", async () => {
    const { service, repository } = createTestService();
    repository.findByToken.mockResolvedValue({
      ...row({
        status: "pending_deposit",
        depositAmount: 5000,
        depositAlias: null,
        holdExpiresAt: z("13:00"),
      }),
      // A booking written while the previous version was still serving.
      transferAlias: " ana.unas ",
    });

    expect((await service.get("t")).deposit).toMatchObject({
      alias: "ana.unas",
    });
  });

  it("get marks a booking with the demo barber, without exposing whose Clerk user it is", async () => {
    const repository = {
      findByToken: vi.fn().mockResolvedValue(row()),
    };
    const service = createPublicBookingService({
      phoneVerification: verifiedPhonePort(),
      repository: repository as any,
      now: () => NOW,
      isDemoUser: (id) => id === "user_manuel",
    });

    const view = await service.get("t");

    expect(view.isDemo).toBe(true);
    expect(JSON.stringify(view)).not.toContain("user_manuel");
  });

  it("projects rejection separately from ordinary cancellation without exposing the private reason", async () => {
    const { service, repository } = createTestService();
    repository.findByToken.mockResolvedValue(
      row({ status: "cancelled", depositRejectionReason: "wrong_amount" }),
    );
    const view = await service.get("t");
    expect(view).toMatchObject({
      status: "cancelled",
      depositRejected: true,
      canCancel: false,
    });
    expect(view).not.toHaveProperty("depositRejectionReason");
  });

  it("get: canCancel is false once started or no longer active; unknown token is NOT_FOUND", async () => {
    const { service, repository } = createTestService();
    repository.findByToken.mockResolvedValue(
      row({ startsAt: z("11:00", "05"), endsAt: z("11:30", "05") }),
    );
    expect((await service.get("t")).canCancel).toBe(false);
    repository.findByToken.mockResolvedValue(row({ status: "cancelled" }));
    expect((await service.get("t")).canCancel).toBe(false);
    repository.findByToken.mockResolvedValue(row({ status: "completed" }));
    expect((await service.get("t")).canCancel).toBe(false);

    repository.findByToken.mockResolvedValue(null);
    expect((await rejects(service.get("t"))).code).toBe("NOT_FOUND");
  });

  it("cancel marks it cancelled by the client and returns the new view", async () => {
    const { service, repository } = createTestService();
    repository.findByToken.mockResolvedValue(row());
    repository.markCancelledByClient.mockResolvedValue({ id: "bk_1" });

    const view = await service.cancel("t");

    expect(repository.markCancelledByClient).toHaveBeenCalledWith(
      "acc_1",
      "pro_1",
      "bk_1",
      NOW,
      NOW,
    );
    expect(view.status).toBe("cancelled");
    expect(view.canCancel).toBe(false);
  });

  it("does not offer a late upload when the hold deadline passes after cancellation", async () => {
    const { repository } = createTestService();
    let current = NOW;
    const deadline = new Date(NOW.getTime() + 60_000);
    const service = createPublicBookingService({
      repository,
      phoneVerification: verifiedPhonePort(),
      now: () => current,
    });
    repository.findByToken.mockResolvedValue(
      row({
        status: "pending_deposit",
        holdExpiresAt: deadline,
        depositAmount: 5000,
      }),
    );
    repository.markCancelledByClient.mockImplementation(() => {
      current = deadline;
      return Promise.resolve({ id: "bk_1" });
    });
    const view = await service.cancel("t");
    expect(view).toMatchObject({ status: "cancelled", deposit: null });
    expect(view).not.toHaveProperty("lateDeposit");
  });

  it("tells the barber when the client cancels, and only then", async () => {
    const { service, repository, notifyBarber } = createTestService();
    repository.findByToken.mockResolvedValue(row());
    repository.markCancelledByClient.mockResolvedValue({ id: "bk_1" });

    await service.cancel("t");

    expect(notifyBarber).toHaveBeenCalledWith("acc_1", "pro_1", {
      title: "Turno cancelado",
      body: "Juan canceló Corte · lun 9/11 10:00",
      url: "/agenda?fecha=2026-11-09",
    });

    notifyBarber.mockClear();
    repository.findByToken.mockResolvedValue(row({ status: "cancelled" }));
    await service.cancel("t");
    expect(notifyBarber).not.toHaveBeenCalled();
  });

  it("keeps the cancellation in the barber's history, and only then", async () => {
    const { service, repository, recordNotice } = createTestService();
    repository.findByToken.mockResolvedValue(row());
    repository.markCancelledByClient.mockResolvedValue({ id: "bk_1" });

    await service.cancel("t");

    expect(recordNotice).toHaveBeenCalledWith("acc_1", "pro_1", {
      kind: "booking_cancelled",
      title: "Turno cancelado",
      body: "Juan canceló Corte · lun 9/11 10:00",
      url: "/agenda?fecha=2026-11-09",
    });

    recordNotice.mockClear();
    repository.findByToken.mockResolvedValue(row({ status: "cancelled" }));
    await service.cancel("t");
    expect(recordNotice).not.toHaveBeenCalled();
  });

  it("cancels even when telling the barber fails", async () => {
    const { service, repository, notifyBarber } = createTestService();
    repository.findByToken.mockResolvedValue(row());
    repository.markCancelledByClient.mockResolvedValue({ id: "bk_1" });
    notifyBarber.mockRejectedValue(new Error("push down"));

    await expect(service.cancel("t")).resolves.toMatchObject({
      status: "cancelled",
    });
  });

  it("cancel is a no-op on an already cancelled booking", async () => {
    const { service, repository } = createTestService();
    repository.findByToken.mockResolvedValue(row({ status: "cancelled" }));
    const view = await service.cancel("t");
    expect(view.status).toBe("cancelled");
    expect(repository.markCancelledByClient).not.toHaveBeenCalled();
  });

  it("cancel is refused once the booking started or finished", async () => {
    const { service, repository } = createTestService();
    repository.findByToken.mockResolvedValue(
      row({ startsAt: z("11:00", "05"), endsAt: z("11:30", "05") }),
    );
    const error = await rejects(service.cancel("t"));
    expect(error.code).toBe("BAD_REQUEST");
    expect(error.message).toBe("Este turno ya no se puede cancelar");
    repository.findByToken.mockResolvedValue(row({ status: "no_show" }));
    expect((await rejects(service.cancel("t"))).code).toBe("BAD_REQUEST");
    expect(repository.markCancelledByClient).not.toHaveBeenCalled();
  });

  it("cancel: unknown token is NOT_FOUND", async () => {
    const { service, repository } = createTestService();
    repository.findByToken.mockResolvedValue(null);
    expect((await rejects(service.cancel("t"))).code).toBe("NOT_FOUND");
  });

  it("cancel: losing a race to another cancel returns the cancelled view", async () => {
    const { service, repository } = createTestService();
    repository.findByToken
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(row({ status: "cancelled" }));
    repository.markCancelledByClient.mockResolvedValue(null);

    const view = await service.cancel("t");

    expect(view.status).toBe("cancelled");
    expect(view.canCancel).toBe(false);
  });

  it("cancel: losing a race to a completion is still a refusal", async () => {
    const { service, repository } = createTestService();
    repository.findByToken
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(row({ status: "completed" }));
    repository.markCancelledByClient.mockResolvedValue(null);

    const error = await rejects(service.cancel("t"));
    expect(error.code).toBe("BAD_REQUEST");
    expect(error.message).toBe("Este turno ya no se puede cancelar");
  });
});

describe("public booking service: waitlist", () => {
  beforeEach(() => vi.resetAllMocks());

  it("closes the waitlist entry of the phone that just booked", async () => {
    const { service, waitlist } = createTestService();

    await service.create({
      slug: "manuel",
      serviceId: "svc_1",
      startsAt: z("13:00"),
      clientName: "Juan",
      clientPhone: "5492984111222",
    });

    expect(waitlist.onBooked).toHaveBeenCalledWith(
      "pro_1",
      "5492984111222",
      "acc_1",
    );
  });

  it("offers the slot a client cancelled to the waitlist, and only then", async () => {
    const { service, repository, waitlist } = createTestService();
    const booking = {
      id: "bk_1",
      accountId: "acc_1",
      professionalId: "pro_1",
      status: "confirmed",
      startsAt: z("13:00"),
      endsAt: z("13:30"),
      clientName: "Juan",
    };
    const row = {
      booking,
      service: { name: "Corte", durationMin: 30, price: 8000 },
      professional: { name: "Manuel", slug: "manuel" },
      timezone: "America/Argentina/Buenos_Aires",
      cancellationWindowHours: 0,
    };
    repository.findByToken.mockResolvedValue(row);
    repository.markCancelledByClient.mockResolvedValue(true);

    await service.cancel("token");
    expect(waitlist.onSlotFreed).toHaveBeenCalledWith({
      accountId: "acc_1",
      professionalId: "pro_1",
      startsAt: z("13:00"),
    });

    // Already cancelled: nothing new was freed.
    waitlist.onSlotFreed.mockClear();
    repository.findByToken.mockResolvedValue({
      ...row,
      booking: { ...booking, status: "cancelled" },
    });
    await service.cancel("token");
    expect(waitlist.onSlotFreed).not.toHaveBeenCalled();
  });
});

describe("an expired account (S4)", () => {
  const unavailable = {
    code: "FORBIDDEN",
    message: "Agenda no disponible por el momento, contactá al negocio",
  };
  const input = {
    slug: "manuel",
    serviceId: "svc_1",
    startsAt: z("13:00"),
    clientName: "Juan",
    clientPhone: "5492984111222",
    proofToken: "proof-proof-proof-proof",
  };

  it("tells the page it is unavailable", async () => {
    const { service, repository } = createTestService();
    repository.findProfile.mockResolvedValue(EXPIRED_PROFILE);

    expect((await service.profile("manuel")).available).toBe(false);
    repository.findProfile.mockResolvedValue(PROFILE);
    expect((await service.profile("manuel")).available).toBe(true);
  });

  it("offers no slots", async () => {
    const { service, repository } = createTestService();
    repository.findProfile.mockResolvedValue(EXPIRED_PROFILE);

    const result = await service.slots("manuel", "svc_1", MONDAY);

    expect(result.slots).toEqual([]);
  });

  it("refuses a new booking before any write", async () => {
    const { service, repository } = createTestService();
    repository.findProfile.mockResolvedValue(EXPIRED_PROFILE);

    await expect(service.create(input)).rejects.toMatchObject(unavailable);
    expect(repository.insertWithPhoneLimit).not.toHaveBeenCalled();
  });

  it("sends no paid WhatsApp code", async () => {
    const { service, repository, phoneVerification } = createTestService();
    repository.findProfile.mockResolvedValue(EXPIRED_PROFILE);

    await expect(
      service.requestCode({ slug: "manuel", clientPhone: input.clientPhone }),
    ).rejects.toMatchObject(unavailable);
    expect(phoneVerification.requestCode).not.toHaveBeenCalled();
  });
});

describe("public booking service: weekSlots", () => {
  it("returns Monday to Sunday and the same free starts as the daily query", async () => {
    const { service, repository } = createTestService();
    repository.listWeekly.mockImplementation((_a, _p, weekday) =>
      Promise.resolve(weekday === 1 ? [SHIFT] : []),
    );
    const week = await service.weekSlots("manuel", SERVICE.id, MONDAY);
    expect(week.timezone).toBe(PROFILE.account.timezone);
    expect(week.days.map(({ date }) => date)).toEqual([
      "2026-11-09",
      "2026-11-10",
      "2026-11-11",
      "2026-11-12",
      "2026-11-13",
      "2026-11-14",
      "2026-11-15",
    ]);
    expect(week.days[0]).toEqual({
      date: MONDAY,
      status: "open",
      slots: (await service.slots("manuel", SERVICE.id, MONDAY)).slots,
    });
    expect(
      week.days
        .slice(1)
        .every((day) => day.status === "closed" && day.slots.length === 0),
    ).toBe(true);
  });

  it("marks a working day without free times as full", async () => {
    const { service, repository } = createTestService();
    repository.listWeekly.mockImplementation((_a, _p, weekday) =>
      Promise.resolve(weekday === 1 ? [SHIFT] : []),
    );
    repository.listExceptions.mockResolvedValue([
      {
        startsAt: new Date("2026-11-09T12:00:00Z"),
        endsAt: new Date("2026-11-09T16:00:00Z"),
      },
    ]);
    const week = await service.weekSlots("manuel", SERVICE.id, MONDAY);
    expect(week.days[0]).toEqual({ date: MONDAY, status: "full", slots: [] });
  });

  it("marks days before today and past the horizon as unavailable", async () => {
    const { service } = createTestService();
    // NOW is Thursday 2026-11-05: Monday to Wednesday of its week are past.
    const current = await service.weekSlots("manuel", SERVICE.id, "2026-11-02");
    expect(current.days.slice(0, 3).map((d) => d.status)).toEqual([
      "unavailable",
      "unavailable",
      "unavailable",
    ]);
    expect(current.days[3]?.status).not.toBe("unavailable");
    // The horizon is 60 days after today: 2027-01-04, a Monday.
    const last = await service.weekSlots("manuel", SERVICE.id, "2027-01-04");
    expect(last.days[0]?.status).not.toBe("unavailable");
    expect(
      last.days
        .slice(1)
        .every((d) => d.status === "unavailable" && !d.slots.length),
    ).toBe(true);
  });

  it("marks every day unavailable when the account is closed", async () => {
    const { service, repository } = createTestService();
    repository.findProfile.mockResolvedValue(EXPIRED_PROFILE);
    const week = await service.weekSlots("manuel", SERVICE.id, MONDAY);
    expect(week.days.every((d) => d.status === "unavailable")).toBe(true);
  });

  it("refuses a week that does not start on Monday", async () => {
    const { service } = createTestService();
    const error = await rejects(
      service.weekSlots("manuel", SERVICE.id, "2026-11-10"),
    );
    expect(error.code).toBe("BAD_REQUEST");
    expect(error.message).toBe("La semana tiene que empezar un lunes");
  });

  it("refuses a week entirely before this week or after the horizon", async () => {
    const { service } = createTestService();
    for (const weekStart of ["2026-10-26", "2027-01-11"]) {
      const error = await rejects(
        service.weekSlots("manuel", SERVICE.id, weekStart),
      );
      expect(error.code).toBe("BAD_REQUEST");
      expect(error.message).toBe(
        "Elegí una fecha entre hoy y los próximos 60 días",
      );
    }
  });
});
