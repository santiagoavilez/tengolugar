import { describe, expect, it } from "vitest";

import {
  CreateProfessionalSchema,
  CreateProfessionalServiceSchema,
  CreateScheduleExceptionSchema,
  CreateServiceSchema,
  CreateTenantSchema,
  CreateWeeklyScheduleSchema,
  ListOfferingsSchema,
  SetActiveSchema,
  UpdateProfessionalSchema,
  UpdateTenantSchema,
} from "../schemas";

const uuid = "123e4567-e89b-42d3-a456-426614174000";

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
      tenantId: uuid,
      id: uuid,
    });
    expect(r).not.toHaveProperty("tenantId");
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
  it("rejects a blank name", () => {
    expect(CreateServiceSchema.safeParse({ name: " " }).success).toBe(false);
  });
});

describe("CreateProfessionalServiceSchema", () => {
  const base = {
    professionalId: uuid,
    serviceId: uuid,
    durationMin: 30,
    price: 0,
  };
  it("accepts a free service", () => {
    expect(CreateProfessionalServiceSchema.safeParse(base).success).toBe(true);
  });
  it("rejects durationMin 0", () => {
    expect(
      CreateProfessionalServiceSchema.safeParse({ ...base, durationMin: 0 })
        .success,
    ).toBe(false);
  });
  it("rejects a negative price", () => {
    expect(
      CreateProfessionalServiceSchema.safeParse({ ...base, price: -5 }).success,
    ).toBe(false);
  });
});

describe("CreateWeeklyScheduleSchema", () => {
  const base = {
    professionalId: uuid,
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
    professionalId: null,
    startsAt: new Date("2026-12-01T10:00:00Z"),
    endsAt: new Date("2026-12-01T11:00:00Z"),
    kind: "break" as const,
  };
  it("accepts a whole-shop exception", () => {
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
  it("rejects an unknown kind", () => {
    expect(
      CreateScheduleExceptionSchema.safeParse({ ...base, kind: "party" })
        .success,
    ).toBe(false);
  });
});

describe("tenant admin schemas", () => {
  it("applies the default timezone and trims the name", () => {
    const r = CreateTenantSchema.parse({ name: " Barber ", slug: "barber-1" });
    expect(r).toMatchObject({
      name: "Barber",
      timezone: "America/Argentina/Buenos_Aires",
    });
  });
  it("rejects a bad slug and an invalid IANA timezone", () => {
    expect(
      CreateTenantSchema.safeParse({ name: "B", slug: "Bad Slug" }).success,
    ).toBe(false);
    expect(
      CreateTenantSchema.safeParse({
        name: "B",
        slug: "b",
        timezone: "Mars/Base",
      }).success,
    ).toBe(false);
  });
  it("update is partial and rejects out-of-range steps", () => {
    expect(UpdateTenantSchema.safeParse({ holdMinutes: 15 }).success).toBe(
      true,
    );
    expect(UpdateTenantSchema.safeParse({ slotStepMin: 0 }).success).toBe(
      false,
    );
  });
});

describe("admin helper schemas", () => {
  it("SetActiveSchema needs a uuid and a boolean", () => {
    expect(
      SetActiveSchema.safeParse({ id: uuid, isActive: false }).success,
    ).toBe(true);
    expect(SetActiveSchema.safeParse({ id: "x", isActive: true }).success).toBe(
      false,
    );
  });
  it("ListOfferingsSchema requires exactly one filter", () => {
    expect(ListOfferingsSchema.safeParse({ serviceId: uuid }).success).toBe(
      true,
    );
    expect(ListOfferingsSchema.safeParse({}).success).toBe(false);
    expect(
      ListOfferingsSchema.safeParse({ serviceId: uuid, professionalId: uuid })
        .success,
    ).toBe(false);
  });
});
