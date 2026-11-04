import { describe, expect, it } from "vitest";

import {
  CreateProfessionalSchema,
  CreateProfessionalServiceSchema,
  CreateScheduleExceptionSchema,
  CreateServiceSchema,
  CreateWeeklyScheduleSchema,
  UpdateProfessionalSchema,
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
