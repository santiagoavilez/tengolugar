import { describe, expect, it } from "vitest";

import {
  CreateAccountSettingsSchema,
  CreateProfessionalSchema,
  CreateScheduleExceptionSchema,
  CreateServiceSchema,
  CreateWeeklyScheduleSchema,
  DeleteScheduleExceptionSchema,
  ListScheduleExceptionsSchema,
  OnboardSchema,
  SetServiceActiveSchema,
  SetWeeklyScheduleSchema,
  UpdateAccountSettingsSchema,
  UpdateProfessionalSchema,
  UpdateProfileSchema,
  UpdateServiceInputSchema,
  UpdateServiceSchema,
} from "../schemas";

const uuid = "123e4567-e89b-42d3-a456-426614174000";

describe("CreateAccountSettingsSchema", () => {
  const base = { name: "Barber�a Juan" };
  it("accepts a name and applies no kind or ids", () => {
    const r = CreateAccountSettingsSchema.parse({
      ...base,
      kind: "shop",
      clerkOrgId: "org_1",
      ownerClerkUserId: "user_1",
    });
    expect(r).not.toHaveProperty("kind");
    expect(r).not.toHaveProperty("clerkOrgId");
    expect(r).not.toHaveProperty("ownerClerkUserId");
  });
  it("accepts a valid IANA timezone and rejects an invalid one", () => {
    expect(
      CreateAccountSettingsSchema.safeParse({
        ...base,
        timezone: "America/Argentina/Buenos_Aires",
      }).success,
    ).toBe(true);
    expect(
      CreateAccountSettingsSchema.safeParse({ ...base, timezone: "Mars/Base" })
        .success,
    ).toBe(false);
  });
  it("bounds slotStepMin and holdMinutes", () => {
    expect(
      CreateAccountSettingsSchema.safeParse({ ...base, slotStepMin: 0 })
        .success,
    ).toBe(false);
    expect(
      CreateAccountSettingsSchema.safeParse({ ...base, holdMinutes: 0 })
        .success,
    ).toBe(false);
    expect(
      CreateAccountSettingsSchema.safeParse({
        ...base,
        slotStepMin: 15,
        holdMinutes: 45,
      }).success,
    ).toBe(true);
  });
  it("accepts a location and trims it", () => {
    const r = CreateAccountSettingsSchema.parse({
      ...base,
      locationName: "  Barber�a Centro ",
      locationAddress: "Roca 123",
    });
    expect(r.locationName).toBe("Barber�a Centro");
  });
  it("rejects a blank name", () => {
    expect(CreateAccountSettingsSchema.safeParse({ name: " " }).success).toBe(
      false,
    );
  });
});

describe("UpdateAccountSettingsSchema", () => {
  it("allows partial input but still validates it", () => {
    expect(UpdateAccountSettingsSchema.safeParse({}).success).toBe(true);
    expect(
      UpdateAccountSettingsSchema.safeParse({ locationAddress: null }).success,
    ).toBe(true);
    expect(
      UpdateAccountSettingsSchema.safeParse({ timezone: "nope" }).success,
    ).toBe(false);
  });
});

describe("CreateProfessionalSchema", () => {
  it("accepts valid input and trims the name", () => {
    const r = CreateProfessionalSchema.parse({
      slug: "juan-1",
      name: "  Juan  ",
    });
    expect(r.name).toBe("Juan");
  });
  it("rejects a bad slug", () => {
    expect(
      CreateProfessionalSchema.safeParse({ slug: "Juan Perez", name: "J" })
        .success,
    ).toBe(false);
  });
  it("rejects a blank name", () => {
    expect(
      CreateProfessionalSchema.safeParse({ slug: "juan", name: "   " }).success,
    ).toBe(false);
  });
  it("rejects a negative deposit", () => {
    expect(
      CreateProfessionalSchema.safeParse({
        slug: "juan",
        name: "J",
        depositAmount: -1,
      }).success,
    ).toBe(false);
  });
  it("does not accept server-owned fields", () => {
    const r = CreateProfessionalSchema.parse({
      slug: "juan",
      name: "J",
      accountId: uuid,
      clerkUserId: "user_1",
      id: uuid,
    });
    expect(r).not.toHaveProperty("accountId");
    expect(r).not.toHaveProperty("clerkUserId");
    expect(r).not.toHaveProperty("id");
  });
});

describe("UpdateProfessionalSchema", () => {
  it("allows partial input", () => {
    expect(UpdateProfessionalSchema.safeParse({ name: "Nuevo" }).success).toBe(
      true,
    );
  });
  it("still validates provided fields", () => {
    expect(UpdateProfessionalSchema.safeParse({ slug: "BAD" }).success).toBe(
      false,
    );
  });
});

describe("CreateServiceSchema", () => {
  const base = { name: "Corte", durationMin: 30, price: 0 };
  it("accepts a free service", () => {
    expect(CreateServiceSchema.safeParse(base).success).toBe(true);
  });
  it("rejects a blank name", () => {
    expect(CreateServiceSchema.safeParse({ ...base, name: " " }).success).toBe(
      false,
    );
  });
  it("rejects durationMin 0", () => {
    expect(
      CreateServiceSchema.safeParse({ ...base, durationMin: 0 }).success,
    ).toBe(false);
  });
  it("rejects a negative price", () => {
    expect(CreateServiceSchema.safeParse({ ...base, price: -5 }).success).toBe(
      false,
    );
  });
  it("does not accept ownership fields", () => {
    const r = CreateServiceSchema.parse({
      ...base,
      accountId: uuid,
      professionalId: uuid,
    });
    expect(r).not.toHaveProperty("accountId");
    expect(r).not.toHaveProperty("professionalId");
  });
  it("update is partial but still validates", () => {
    expect(UpdateServiceSchema.safeParse({ price: 100 }).success).toBe(true);
    expect(UpdateServiceSchema.safeParse({ durationMin: 0 }).success).toBe(
      false,
    );
  });
});

describe("CreateWeeklyScheduleSchema", () => {
  const base = {
    dayOfWeek: 1,
    startMinute: 540,
    endMinute: 1080,
  };
  it("accepts a valid shift", () => {
    expect(CreateWeeklyScheduleSchema.safeParse(base).success).toBe(true);
  });
  it("accepts a shift ending at midnight (1440)", () => {
    expect(
      CreateWeeklyScheduleSchema.safeParse({ ...base, endMinute: 1440 })
        .success,
    ).toBe(true);
  });
  it("rejects endMinute <= startMinute", () => {
    expect(
      CreateWeeklyScheduleSchema.safeParse({ ...base, endMinute: 540 }).success,
    ).toBe(false);
    expect(
      CreateWeeklyScheduleSchema.safeParse({ ...base, endMinute: 100 }).success,
    ).toBe(false);
  });
  it("rejects out-of-range values", () => {
    expect(
      CreateWeeklyScheduleSchema.safeParse({ ...base, dayOfWeek: 7 }).success,
    ).toBe(false);
    expect(
      CreateWeeklyScheduleSchema.safeParse({ ...base, startMinute: -1 })
        .success,
    ).toBe(false);
    expect(
      CreateWeeklyScheduleSchema.safeParse({ ...base, endMinute: 1441 })
        .success,
    ).toBe(false);
  });
});

describe("CreateScheduleExceptionSchema", () => {
  const base = {
    startsAt: new Date("2026-12-01T10:00:00Z"),
    endsAt: new Date("2026-12-01T11:00:00Z"),
    kind: "break" as const,
  };
  it("accepts a valid exception", () => {
    expect(CreateScheduleExceptionSchema.safeParse(base).success).toBe(true);
  });
  it("rejects endsAt <= startsAt", () => {
    expect(
      CreateScheduleExceptionSchema.safeParse({
        ...base,
        endsAt: base.startsAt,
      }).success,
    ).toBe(false);
  });
  it("does not accept ownership fields", () => {
    const r = CreateScheduleExceptionSchema.parse({
      ...base,
      accountId: uuid,
      professionalId: uuid,
    });
    expect(r).not.toHaveProperty("accountId");
    expect(r).not.toHaveProperty("professionalId");
  });
  it("rejects an unknown kind", () => {
    expect(
      CreateScheduleExceptionSchema.safeParse({ ...base, kind: "party" })
        .success,
    ).toBe(false);
  });
});

describe("OnboardSchema", () => {
  const base = { name: "Juan", slug: "juan-barber" };
  it("applies the Argentina timezone by default", () => {
    expect(OnboardSchema.parse(base).timezone).toBe(
      "America/Argentina/Buenos_Aires",
    );
  });
  it("requires a valid slug and rejects server-owned fields", () => {
    expect(OnboardSchema.safeParse({ ...base, slug: "Juan B" }).success).toBe(
      false,
    );
    expect(OnboardSchema.safeParse({ name: "Juan" }).success).toBe(false);
    const r = OnboardSchema.parse({ ...base, kind: "shop", accountId: uuid });
    expect(r).not.toHaveProperty("kind");
    expect(r).not.toHaveProperty("accountId");
  });
  it("accepts optional whatsapp and location", () => {
    expect(
      OnboardSchema.parse({
        ...base,
        whatsapp: "+5492984000000",
        locationName: "Barbería Centro",
        locationAddress: "Roca 123",
      }).locationName,
    ).toBe("Barbería Centro");
  });
});

describe("UpdateProfileSchema", () => {
  it("does not allow changing the slug or activation", () => {
    const r = UpdateProfileSchema.parse({
      name: "Nuevo",
      slug: "otro",
      isActive: false,
      minLeadMinutes: 15,
    });
    expect(r).toEqual({ name: "Nuevo", minLeadMinutes: 15 });
  });
});

describe("service input schemas", () => {
  it("UpdateServiceInputSchema requires a uuid id and ignores isActive", () => {
    expect(
      UpdateServiceInputSchema.safeParse({ id: "x", data: {} }).success,
    ).toBe(false);
    const r = UpdateServiceInputSchema.parse({
      id: uuid,
      data: { price: 9000, isActive: false },
    });
    expect(r.data).toEqual({ price: 9000 });
  });
  it("SetServiceActiveSchema requires id and boolean", () => {
    expect(SetServiceActiveSchema.parse({ id: uuid, isActive: false })).toEqual(
      { id: uuid, isActive: false },
    );
    expect(SetServiceActiveSchema.safeParse({ id: uuid }).success).toBe(false);
  });
});

describe("schedule input schemas", () => {
  const shift = { dayOfWeek: 1, startMinute: 540, endMinute: 780 };
  it("SetWeeklyScheduleSchema accepts rows, an empty week, and strips ownership", () => {
    expect(SetWeeklyScheduleSchema.parse({ rows: [] })).toEqual({ rows: [] });
    const r = SetWeeklyScheduleSchema.parse({
      rows: [{ ...shift, accountId: uuid, professionalId: uuid }],
    });
    expect(r.rows).toEqual([shift]);
  });
  it("SetWeeklyScheduleSchema rejects an invalid row and absurd sizes", () => {
    expect(
      SetWeeklyScheduleSchema.safeParse({
        rows: [{ ...shift, endMinute: 540 }],
      }).success,
    ).toBe(false);
    expect(
      SetWeeklyScheduleSchema.safeParse({ rows: Array(71).fill(shift) })
        .success,
    ).toBe(false);
  });
  it("ListScheduleExceptionsSchema requires to after from", () => {
    const from = new Date("2026-12-01T00:00:00Z");
    expect(
      ListScheduleExceptionsSchema.safeParse({
        from,
        to: new Date("2026-12-31T00:00:00Z"),
      }).success,
    ).toBe(true);
    expect(
      ListScheduleExceptionsSchema.safeParse({ from, to: from }).success,
    ).toBe(false);
  });
  it("DeleteScheduleExceptionSchema requires a uuid", () => {
    expect(DeleteScheduleExceptionSchema.safeParse({ id: "x" }).success).toBe(
      false,
    );
    expect(DeleteScheduleExceptionSchema.parse({ id: uuid })).toEqual({
      id: uuid,
    });
  });
});
