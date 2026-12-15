import { describe, expect, it } from "vitest";

import {
  AttendanceStatsSchema,
  BookingDaySchema,
  BookingReminderSubscribeSchema,
  CancelBookingSchema,
  CreateAppointmentSchema,
  CreateBlockSchema,
  CreateScheduleExceptionSchema,
  CreateServiceSchema,
  CreateWeeklyScheduleSchema,
  DeleteScheduleExceptionSchema,
  DepositSettingsSchema,
  ListNotificationsSchema,
  ListScheduleExceptionsSchema,
  MarkAttendanceSchema,
  MarkNotificationReadSchema,
  OnboardSchema,
  PublicBookingTokenSchema,
  PublicCreateBookingSchema,
  PublicProfileSchema,
  PublicSlotsSchema,
  PublicWeekSlotsSchema,
  PushSubscribeSchema,
  PushUnsubscribeSchema,
  SetServiceActiveSchema,
  SetWeeklyScheduleSchema,
  UpdateAccountSettingsSchema,
  UpdateProfessionalSchema,
  UpdateProfileSchema,
  UpdateServiceInputSchema,
  UpdateServiceSchema,
} from "../schemas";

const uuid = "123e4567-e89b-42d3-a456-426614174000";

describe("CancelBookingSchema reason", () => {
  it("accepts no reason and makes an empty reason absent", () => {
    expect(CancelBookingSchema.parse({ id: uuid }).reason).toBeUndefined();
    expect(
      CancelBookingSchema.parse({ id: uuid, reason: " \t\n " }).reason,
    ).toBeUndefined();
  });

  it("returns single-line text for the template and rejects long reasons", () => {
    expect(
      CancelBookingSchema.parse({
        id: uuid,
        reason: "  Cambio\n de\t horario ",
      }).reason,
    ).toBe("Cambio de horario");
    expect(
      CancelBookingSchema.safeParse({ id: uuid, reason: "x".repeat(201) })
        .success,
    ).toBe(false);
  });

  it.each(["http://", "HTTPS://", "WWW.", "app://"])(
    "rejects a cancellation reason containing %s",
    (prefix) => {
      const result = CancelBookingSchema.safeParse({
        id: uuid,
        reason: `Consultá ${prefix}example.com`,
      });

      expect(result.error?.issues).toMatchObject([
        { path: ["reason"], message: "El motivo no puede tener links." },
      ]);
    },
  );
});

describe("UpdateAccountSettingsSchema (fields)", () => {
  const base = { name: "Barber�a Juan" };
  it("accepts a name and applies no kind or ids", () => {
    const r = UpdateAccountSettingsSchema.parse({
      ...base,
      kind: "shop",
      clerkOrgId: "org_1",
      ownerClerkUserId: "user_1",
    });
    expect(r).not.toHaveProperty("kind");
    expect(r).not.toHaveProperty("clerkOrgId");
    expect(r).not.toHaveProperty("ownerClerkUserId");
  });
  it("never takes the paid access: only /admin sets accessStatus, accessUntil or plan", () => {
    const r = UpdateAccountSettingsSchema.parse({
      ...base,
      accessStatus: "active",
      accessUntil: new Date("2999-01-01T00:00:00Z"),
      plan: "pro",
    });
    expect(r).not.toHaveProperty("accessStatus");
    expect(r).not.toHaveProperty("accessUntil");
    expect(r).not.toHaveProperty("plan");
  });
  it("accepts a valid IANA timezone and rejects an invalid one", () => {
    expect(
      UpdateAccountSettingsSchema.safeParse({
        ...base,
        timezone: "America/Argentina/Buenos_Aires",
      }).success,
    ).toBe(true);
    expect(
      UpdateAccountSettingsSchema.safeParse({ ...base, timezone: "Mars/Base" })
        .success,
    ).toBe(false);
  });
  it("bounds slotStepMin and holdMinutes", () => {
    expect(
      UpdateAccountSettingsSchema.safeParse({ ...base, slotStepMin: 0 })
        .success,
    ).toBe(false);
    expect(
      UpdateAccountSettingsSchema.safeParse({ ...base, holdMinutes: 0 })
        .success,
    ).toBe(false);
    expect(
      UpdateAccountSettingsSchema.safeParse({
        ...base,
        slotStepMin: 15,
        holdMinutes: 30,
      }).success,
    ).toBe(true);
  });
  it("accepts each supported deposit hold", () => {
    for (const holdMinutes of [15, 30, 60, 120]) {
      expect(
        UpdateAccountSettingsSchema.safeParse({ ...base, holdMinutes }).success,
      ).toBe(true);
    }
  });
  it("accepts a location and trims it", () => {
    const r = UpdateAccountSettingsSchema.parse({
      ...base,
      locationName: "  Barber�a Centro ",
      locationAddress: "Roca 123",
    });
    expect(r.locationName).toBe("Barber�a Centro");
  });
  it("rejects a blank name", () => {
    expect(UpdateAccountSettingsSchema.safeParse({ name: " " }).success).toBe(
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

describe("UpdateProfessionalSchema (fields)", () => {
  it("accepts valid input and trims the name", () => {
    const r = UpdateProfessionalSchema.parse({
      slug: "juan-1",
      name: "  Juan  ",
    });
    expect(r.name).toBe("Juan");
  });
  it("rejects a bad slug", () => {
    expect(
      UpdateProfessionalSchema.safeParse({ slug: "Juan Perez", name: "J" })
        .success,
    ).toBe(false);
  });
  it("rejects a slug over the shared 40-char limit", () => {
    expect(
      UpdateProfessionalSchema.safeParse({ slug: "a".repeat(41), name: "J" })
        .success,
    ).toBe(false);
    expect(
      UpdateProfessionalSchema.safeParse({ slug: "a".repeat(40), name: "J" })
        .success,
    ).toBe(true);
  });
  it("rejects a blank name", () => {
    expect(
      UpdateProfessionalSchema.safeParse({ slug: "juan", name: "   " }).success,
    ).toBe(false);
  });
  it("rejects a negative deposit", () => {
    expect(
      UpdateProfessionalSchema.safeParse({
        slug: "juan",
        name: "J",
        depositAmount: -1,
      }).success,
    ).toBe(false);
  });
  it("does not accept server-owned fields", () => {
    const r = UpdateProfessionalSchema.parse({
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
  it("reports Spanish messages for the service form", () => {
    const messages = (input: object) =>
      CreateServiceSchema.safeParse({ ...base, ...input }).error?.issues.map(
        (i) => i.message,
      );
    expect(messages({ name: " " })).toEqual(["Ingresá el nombre del servicio"]);
    expect(messages({ durationMin: 0 })).toEqual([
      "La duración debe ser de al menos 1 minuto",
    ]);
    expect(messages({ durationMin: 481 })).toEqual([
      "La duración no puede superar las 8 horas",
    ]);
    expect(messages({ price: 1_000_001 })).toEqual([
      "El precio no puede superar $ 1.000.000",
    ]);
    expect(messages({ durationMin: NaN })).toEqual([
      "Ingresá la duración en minutos",
    ]);
    expect(messages({ price: NaN })).toEqual(["Ingresá el precio"]);
    expect(messages({ price: -5 })).toEqual([
      "El precio no puede ser negativo",
    ]);
    expect(messages({ price: 1.5 })).toEqual([
      "Ingresá el precio en pesos, sin centavos",
    ]);
  });
  it("keeps the shared NAME and MONEY boundaries", () => {
    const ok = (input: object) =>
      CreateServiceSchema.safeParse({ ...base, ...input }).success;
    expect(ok({ name: "a" })).toBe(true);
    expect(ok({ name: "a".repeat(255) })).toBe(true);
    expect(ok({ name: "a".repeat(256) })).toBe(false);
    expect(ok({ name: "" })).toBe(false);
    expect(ok({ name: "   " })).toBe(false);
    expect(ok({ price: 0 })).toBe(true);
    expect(ok({ price: 1_000_000 })).toBe(true);
    expect(ok({ durationMin: 480 })).toBe(true);
    expect(ok({ price: -1 })).toBe(false);
    expect(ok({ price: 1.5 })).toBe(false);
    expect(CreateServiceSchema.parse({ ...base, name: "  Corte  " }).name).toBe(
      "Corte",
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
  const base = {
    name: "Juan",
    slug: "juan-barber",
    whatsapp: "2984 123456",
    locationAddress: "Roca 123, Neuquen",
    city: "Neuquén",
    province: "Neuquén",
    photoPublicId: "dev/professionals/user_1/abc",
  };
  const messageFor = (input: object, path: string) =>
    OnboardSchema.safeParse(input).error?.issues.find((i) => i.path[0] === path)
      ?.message;

  it("parses the minimum input, normalizes the WhatsApp and has no timezone", () => {
    const r = OnboardSchema.parse(base);
    expect(r.whatsapp).toBe("5492984123456");
    expect(r).not.toHaveProperty("timezone");
    expect(r.locationName).toBeUndefined();
    expect(r.bio).toBeUndefined();
  });
  it("requires a valid slug and rejects server-owned fields", () => {
    expect(OnboardSchema.safeParse({ ...base, slug: "Juan B" }).success).toBe(
      false,
    );
    expect(
      OnboardSchema.safeParse({ ...base, slug: "a".repeat(41) }).success,
    ).toBe(false);
    const r = OnboardSchema.parse({
      ...base,
      kind: "shop",
      accountId: uuid,
      timezone: "America/Bogota",
    });
    expect(r).not.toHaveProperty("kind");
    expect(r).not.toHaveProperty("accountId");
    expect(r).not.toHaveProperty("timezone");
  });
  it.each(["whatsapp", "locationAddress", "photoPublicId"])(
    "requires %s",
    (key) => {
      const input: Record<string, unknown> = { ...base };
      delete input[key];
      expect(OnboardSchema.safeParse(input).success).toBe(false);
      expect(OnboardSchema.safeParse({ ...input, [key]: "  " }).success).toBe(
        false,
      );
    },
  );
  it("tells the user how to write the WhatsApp number", () => {
    expect(
      messageFor({ ...base, whatsapp: "0298 15 4123456" }, "whatsapp"),
    ).toMatch(/sin el 0 y sin el 15.*2984 123456/);
  });
  it("trims the address and treats blank shop name and bio as absent", () => {
    const r = OnboardSchema.parse({
      ...base,
      locationAddress: "  Roca 123  ",
      locationName: "  ",
      bio: "",
    });
    expect(r.locationAddress).toBe("Roca 123");
    expect(r.locationName).toBeUndefined();
    expect(r.bio).toBeUndefined();
  });
  it("caps the bio at 280 characters", () => {
    expect(
      OnboardSchema.safeParse({ ...base, bio: "x".repeat(280) }).success,
    ).toBe(true);
    expect(
      OnboardSchema.safeParse({ ...base, bio: "x".repeat(281) }).success,
    ).toBe(false);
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

describe("schedule schema messages are Spanish", () => {
  const firstMessage = (r: {
    error?: { issues: { message: string }[] };
  }): string | undefined => r.error?.issues[0]?.message;
  const at = new Date("2026-12-01T10:00:00Z");

  it("weekly row end before start", () => {
    expect(
      firstMessage(
        CreateWeeklyScheduleSchema.safeParse({
          dayOfWeek: 1,
          startMinute: 600,
          endMinute: 600,
        }),
      ),
    ).toBe("La hora de fin debe ser posterior a la de inicio");
  });
  it("exception end before start", () => {
    expect(
      firstMessage(
        CreateScheduleExceptionSchema.safeParse({
          kind: "break",
          startsAt: at,
          endsAt: at,
        }),
      ),
    ).toBe("El fin debe ser posterior al inicio");
  });
  it("list range end before start", () => {
    expect(
      firstMessage(
        ListScheduleExceptionsSchema.safeParse({ from: at, to: at }),
      ),
    ).toBe("El fin del rango debe ser posterior al inicio");
  });
});

describe("booking schemas", () => {
  const start = new Date("2026-11-09T13:00:00Z");
  const end = new Date("2026-11-09T14:00:00Z");

  // Blocks keep their pre-BOOK-002 rule: the 5-720 limit is for appointments,
  // and "Resto del día" from 08:00 blocks 960 minutes.
  it("accepts a block for the rest of the day, longer than 720 minutes", () => {
    expect(
      CreateBlockSchema.safeParse({
        startsAt: start,
        endsAt: new Date(start.getTime() + 960 * 60_000),
      }).success,
    ).toBe(true);
  });

  it("BookingDaySchema accepts a real calendar date and rejects the rest in Spanish", () => {
    expect(BookingDaySchema.safeParse({ date: "2026-11-09" }).success).toBe(
      true,
    );
    for (const date of ["2026-13-01", "2026-02-30", "09/11/2026", ""]) {
      const r = BookingDaySchema.safeParse({ date });
      expect(r.success).toBe(false);
      expect(r.error?.issues[0]?.message).toBe("La fecha no es válida");
    }
  });

  it("CreateBlockSchema requires end after start and trims the note", () => {
    const ok = CreateBlockSchema.parse({
      startsAt: start,
      endsAt: end,
      note: "  Trámite ",
    });
    expect(ok.note).toBe("Trámite");
    const bad = CreateBlockSchema.safeParse({ startsAt: end, endsAt: start });
    expect(bad.error?.issues[0]?.message).toBe(
      "El fin debe ser posterior al inicio",
    );
  });

  it("CreateBlockSchema turns a blank note into absent and strips owner ids", () => {
    const r = CreateBlockSchema.parse({
      startsAt: start,
      endsAt: end,
      note: "  ",
      accountId: "evil",
      status: "confirmed",
    });
    expect(r.note).toBeUndefined();
    expect(r).not.toHaveProperty("accountId");
    expect(r).not.toHaveProperty("status");
  });

  it("CreateAppointmentSchema requires a service and a client name", () => {
    const base = { serviceId: uuid, startsAt: start };
    const r = CreateAppointmentSchema.safeParse({ ...base, clientName: " " });
    expect(r.error?.issues[0]?.message).toBe("Ingresá el nombre del cliente");
    expect(
      CreateAppointmentSchema.safeParse({
        ...base,
        clientName: "Juan",
        clientPhone: " ",
      }).data?.clientPhone,
    ).toBeUndefined();
    expect(
      CreateAppointmentSchema.safeParse({
        serviceId: "x",
        startsAt: start,
        clientName: "Juan",
      }).success,
    ).toBe(false);
  });

  it("CancelBookingSchema needs a uuid", () => {
    expect(CancelBookingSchema.safeParse({ id: uuid }).success).toBe(true);
    expect(CancelBookingSchema.safeParse({ id: "1" }).success).toBe(false);
  });
});

describe("public booking schemas", () => {
  const start = new Date("2026-11-09T13:00:00Z");

  it("PublicProfileSchema and PublicSlotsSchema need a slug, a service uuid and a real date", () => {
    expect(PublicProfileSchema.safeParse({ slug: "" }).success).toBe(false);
    expect(PublicProfileSchema.safeParse({ slug: "manuel" }).success).toBe(
      true,
    );
    const base = { slug: "manuel", serviceId: uuid };
    expect(
      PublicSlotsSchema.safeParse({ ...base, date: "2026-11-09" }).success,
    ).toBe(true);
    expect(
      PublicSlotsSchema.safeParse({ ...base, date: "2026-02-31" }).error
        ?.issues[0]?.message,
    ).toBe("La fecha no es válida");
    expect(
      PublicSlotsSchema.safeParse({
        slug: "manuel",
        serviceId: "x",
        date: "2026-11-09",
      }).success,
    ).toBe(false);
  });

  it("PublicWeekSlotsSchema needs a slug, a service uuid and a real week start", () => {
    const base = { slug: "manuel", serviceId: uuid };
    expect(
      PublicWeekSlotsSchema.safeParse({ ...base, weekStart: "2026-11-09" })
        .success,
    ).toBe(true);
    expect(
      PublicWeekSlotsSchema.safeParse({ ...base, weekStart: "2026-02-31" })
        .error?.issues[0]?.message,
    ).toBe("La fecha no es válida");
    expect(PublicWeekSlotsSchema.safeParse(base).success).toBe(false);
  });

  it("PublicCreateBookingSchema normalizes the phone and strips unknown keys", () => {
    const r = PublicCreateBookingSchema.parse({
      slug: "manuel",
      serviceId: uuid,
      startsAt: start,
      clientName: " Juan ",
      clientPhone: "+54 9 2984 12-3456",
      status: "confirmed",
      accountId: "evil",
    });
    expect(r.clientName).toBe("Juan");
    expect(r.clientPhone).toBe("5492984123456");
    expect(r).not.toHaveProperty("status");
    expect(r).not.toHaveProperty("accountId");
  });

  it("PublicCreateBookingSchema asks for a name and a valid WhatsApp in Spanish", () => {
    const base = { slug: "manuel", serviceId: uuid, startsAt: start };
    expect(
      PublicCreateBookingSchema.safeParse({
        ...base,
        clientName: " ",
        clientPhone: "2984123456",
      }).error?.issues[0]?.message,
    ).toBe("Ingresá tu nombre");
    expect(
      PublicCreateBookingSchema.safeParse({
        ...base,
        clientName: "Juan",
        clientPhone: "",
      }).error?.issues[0]?.message,
    ).toBe("Ingresá tu WhatsApp");
    expect(
      PublicCreateBookingSchema.safeParse({
        ...base,
        clientName: "Juan",
        clientPhone: "12345",
      }).error?.issues[0]?.message,
    ).toBe("Escribí tu número sin el 0 y sin el 15, por ejemplo 2984 123456");
  });

  it("PublicBookingTokenSchema rejects short or oversized tokens", () => {
    expect(PublicBookingTokenSchema.safeParse({ token: "abc" }).success).toBe(
      false,
    );
    expect(
      PublicBookingTokenSchema.safeParse({ token: "a".repeat(43) }).success,
    ).toBe(true);
    expect(
      PublicBookingTokenSchema.safeParse({ token: "a".repeat(201) }).success,
    ).toBe(false);
  });
});

describe("push subscription schemas", () => {
  const device = {
    endpoint: "https://fcm.googleapis.com/fcm/send/abc",
    p256dh: "BNcR",
    auth: "tBHI",
    userAgent: "Mozilla/5.0",
  };

  it("accepts a browser subscription, with or without a user agent", () => {
    expect(PushSubscribeSchema.safeParse(device).success).toBe(true);
    const { userAgent: _ua, ...bare } = device;
    expect(PushSubscribeSchema.safeParse(bare).success).toBe(true);
  });

  it("rejects a non-https endpoint, empty keys and oversized fields", () => {
    const bad = [
      { ...device, endpoint: "http://push.example/1" },
      { ...device, endpoint: "not a url" },
      { ...device, p256dh: "" },
      { ...device, auth: "" },
      { ...device, endpoint: `https://fcm.googleapis.com/${"a".repeat(2048)}` },
      { ...device, userAgent: "a".repeat(501) },
    ];
    for (const input of bad)
      expect(PushSubscribeSchema.safeParse(input).success).toBe(false);
  });

  it("only accepts endpoints of the browser push services", () => {
    const at = (endpoint: string) =>
      PushSubscribeSchema.safeParse({ ...device, endpoint }).success;
    expect(at("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(at("https://updates.push.services.mozilla.com/wpush/v2/abc")).toBe(
      true,
    );
    expect(at("https://web.push.apple.com/QGx")).toBe(true);
    expect(at("https://wns2-bn3p.notify.windows.com/w/?token=abc")).toBe(true);
    // Anything else would make the server POST to a host a user picked.
    expect(at("https://internal.example/hook")).toBe(false);
    expect(at("https://127.0.0.1/hook")).toBe(false);
    expect(at("https://fcm.googleapis.com.evil.example/x")).toBe(false);
    expect(at("https://evilnotify.windows.com/x")).toBe(false);
  });

  it("unsubscribes by endpoint only", () => {
    expect(
      PushUnsubscribeSchema.safeParse({ endpoint: device.endpoint }).success,
    ).toBe(true);
    expect(PushUnsubscribeSchema.safeParse({}).success).toBe(false);
  });

  it("subscribes a booking reminder by token, with the same endpoint rules", () => {
    const token = "a".repeat(43);
    const { userAgent: _ua, ...keys } = device;
    expect(BookingReminderSubscribeSchema.parse({ token, ...device })).toEqual({
      token,
      ...keys,
    });
    expect(BookingReminderSubscribeSchema.safeParse({ ...keys }).success).toBe(
      false,
    );
    expect(
      BookingReminderSubscribeSchema.safeParse({
        token,
        ...keys,
        endpoint: "https://internal.example/hook",
      }).success,
    ).toBe(false);
  });
});

describe("notification schemas", () => {
  const id = "3f2b8c1e-8d4a-4c7e-9b1a-2d5e6f7a8b9c";

  it("lists the first page by default, 20 rows", () => {
    expect(ListNotificationsSchema.parse({})).toEqual({ limit: 20 });
  });

  it("continues after a cursor and caps the page size", () => {
    expect(ListNotificationsSchema.parse({ cursor: id, limit: 50 })).toEqual({
      cursor: id,
      limit: 50,
    });
    for (const input of [{ cursor: "nope" }, { limit: 0 }, { limit: 51 }])
      expect(ListNotificationsSchema.safeParse(input).success).toBe(false);
  });

  it("marks one notification read by its id", () => {
    expect(MarkNotificationReadSchema.safeParse({ id }).success).toBe(true);
    expect(MarkNotificationReadSchema.safeParse({ id: "x" }).success).toBe(
      false,
    );
  });
});

describe("MarkAttendanceSchema", () => {
  const id = "11111111-1111-4111-8111-111111111111";

  it("accepts only came (completed) or did not come (no_show)", () => {
    for (const status of ["completed", "no_show"])
      expect(MarkAttendanceSchema.safeParse({ id, status }).success).toBe(true);
    for (const status of ["confirmed", "cancelled", "pending_deposit"])
      expect(MarkAttendanceSchema.safeParse({ id, status }).success).toBe(
        false,
      );
  });
});

describe("AttendanceStatsSchema", () => {
  it("accepts a half-open range of calendar days", () => {
    expect(
      AttendanceStatsSchema.safeParse({ from: "2026-11-01", to: "2026-12-01" })
        .success,
    ).toBe(true);
  });

  it("accepts up to 366 days and rejects a longer range", () => {
    expect(
      AttendanceStatsSchema.safeParse({ from: "2028-01-01", to: "2029-01-01" })
        .success,
    ).toBe(true);
    const tooLong = AttendanceStatsSchema.safeParse({
      from: "2026-01-01",
      to: "2027-01-03",
    });
    expect(tooLong.success).toBe(false);
    expect(tooLong.error?.issues[0]?.message).toBe(
      "El rango puede ser de hasta 366 días",
    );
  });

  it("rejects an empty or reversed range and invalid days", () => {
    for (const input of [
      { from: "2026-11-01", to: "2026-11-01" },
      { from: "2026-12-01", to: "2026-11-01" },
      { from: "2026-02-30", to: "2026-03-01" },
    ])
      expect(AttendanceStatsSchema.safeParse(input).success).toBe(false);
  });
});

describe("DepositSettingsSchema", () => {
  const on = {
    depositMode: "transfer",
    depositAmount: 5000,
    transferAlias: "  ana.unas ",
    holdMinutes: 30,
  };
  const messages = (input: unknown) => {
    const result = DepositSettingsSchema.safeParse(input);
    return result.success
      ? {}
      : Object.fromEntries(
          result.error.issues.map((i) => [i.path.join("."), i.message]),
        );
  };

  it("accepts enabled terms and trims the alias", () => {
    expect(DepositSettingsSchema.parse(on)).toEqual({
      ...on,
      transferAlias: "ana.unas",
    });
  });

  it("requires an amount and an alias while deposits are on", () => {
    expect(
      messages({ ...on, depositAmount: null, transferAlias: " " }),
    ).toEqual({
      depositAmount: "Ingresá el monto de la seña",
      transferAlias: "Ingresá el alias para transferencias",
    });
    expect(messages({ ...on, depositAmount: 0 })).toEqual({
      depositAmount: "Ingresá el monto de la seña",
    });
  });

  it("lets deposits be off with or without terms, storing a blank alias as null", () => {
    expect(
      DepositSettingsSchema.parse({
        ...on,
        depositMode: "off",
        depositAmount: null,
        transferAlias: "",
      }),
    ).toEqual({
      depositMode: "off",
      depositAmount: null,
      transferAlias: null,
      holdMinutes: 30,
    });
  });

  it.each([
    "x",
    "ana",
    "alias.demasiado.largo.x",
    "ana unas",
    "ana_unas",
    "añá.uñas",
  ])(
    "refuses %j as an alias while deposits are on (BCRA: 6-20 letters, digits, dots or hyphens)",
    (transferAlias) => {
      expect(messages({ ...on, transferAlias })).toEqual({
        transferAlias:
          "El alias tiene entre 6 y 20 caracteres: letras, números, puntos o guiones",
      });
    },
  );

  it.each(["ana.unas", "MANU-77", "a1b2c3", "alias.de.veinte.cha"])(
    "accepts the alias %j",
    (transferAlias) => {
      expect(messages({ ...on, transferAlias })).toEqual({});
    },
  );

  it("keeps a stored hold outside today's choices while deposits are off", () => {
    expect(messages({ ...on, depositMode: "off", holdMinutes: 45 })).toEqual(
      {},
    );
  });

  it("keeps a stored alias in any shape while deposits are off", () => {
    expect(messages({ ...on, depositMode: "off", transferAlias: "x" })).toEqual(
      {},
    );
  });

  it("only takes the offered hold times", () => {
    // Every message, not just the last: the form shows the first one.
    for (const holdMinutes of [0, 1441, 30.5])
      expect(
        new Set(
          DepositSettingsSchema.safeParse({
            ...on,
            holdMinutes,
          }).error?.issues.map((i) => i.message),
        ),
      ).toEqual(new Set(["Elegí un plazo de 15, 30, 60 o 120 minutos."]));
    expect(messages({ ...on, holdMinutes: 45 })).toEqual({
      holdMinutes: "Elegí un plazo de 15, 30, 60 o 120 minutos.",
    });
  });
});
