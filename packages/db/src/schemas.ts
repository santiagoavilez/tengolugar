import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

import {
  BIO_MAX_LENGTH,
  normalizeArgentineWhatsapp,
  SLUG_MAX_LENGTH,
  SLUG_PATTERN,
  slugProblem,
} from "./onboarding-rules";
import {
  Account,
  agendaCopilotResolution,
  ClientNote,
  depositMode,
  Professional,
  ScheduleException,
  Service,
  WeeklySchedule,
} from "./schema";

/** Argentina's 24 jurisdictions; stored by name, shared by validation and forms. */
export const ARGENTINA_PROVINCES = [
  "Buenos Aires",
  "Catamarca",
  "Chaco",
  "Chubut",
  "Ciudad Autónoma de Buenos Aires",
  "Córdoba",
  "Corrientes",
  "Entre Ríos",
  "Formosa",
  "Jujuy",
  "La Pampa",
  "La Rioja",
  "Mendoza",
  "Misiones",
  "Neuquén",
  "Río Negro",
  "Salta",
  "San Juan",
  "San Luis",
  "Santa Cruz",
  "Santa Fe",
  "Santiago del Estero",
  "Tierra del Fuego, Antártida e Islas del Atlántico Sur",
  "Tucumán",
] as const;
const CITY = z
  .string({
    required_error: "Ingresá tu ciudad",
    invalid_type_error: "Ingresá tu ciudad",
  })
  .trim()
  .min(1, "Ingresá tu ciudad")
  .max(120, "Máximo 120 caracteres");
const PROVINCE = z
  .string({
    required_error: "Elegí tu provincia",
    invalid_type_error: "Elegí tu provincia",
  })
  .pipe(
    z.enum(ARGENTINA_PROVINCES, {
      errorMap: () => ({ message: "Elegí tu provincia" }),
    }),
  );

// Server-owned fields are never accepted from clients. Ownership (account and
// barber) is always resolved from the Clerk session, never from input.
const OMIT = {
  id: true,
  accountId: true,
  createdAt: true,
  updatedAt: true,
} as const;
const OMIT_OWNED = { ...OMIT, professionalId: true } as const;

const nameField = (required: string, tooLong?: string) =>
  z.string().trim().min(1, required).max(255, tooLong);
const NAME = nameField("Name is required");
const SLUG = z
  .string()
  .trim()
  .min(1)
  .max(SLUG_MAX_LENGTH)
  .regex(SLUG_PATTERN, "Slug may only contain a-z, 0-9 and hyphens");
const moneyField = (messages: { type?: string; int?: string; min?: string }) =>
  z
    .number({
      invalid_type_error: messages.type,
      required_error: messages.type,
    })
    .int(messages.int)
    .min(0, messages.min);
const MONEY = moneyField({});
// Cheap IANA check: Intl throws RangeError on an unknown zone.
const IANA_TIMEZONE = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, "Invalid IANA timezone");
const MINUTE_OF_DAY = z.number().int().min(0).max(1440);

export const DEPOSIT_HOLD_MINUTES = [15, 30, 60, 120] as const;

// Account settings only: kind and Clerk ids are set by onboarding code.
const HOLD_MINUTES = z
  .number()
  .refine(
    (value) => DEPOSIT_HOLD_MINUTES.some((minutes) => minutes === value),
    "Elegí un plazo de 15, 30, 60 o 120 minutos.",
  );
const accountRefine = {
  name: NAME,
  timezone: IANA_TIMEZONE.optional(),
  slotStepMin: z.number().int().min(5).max(240).optional(),
  holdMinutes: HOLD_MINUTES.optional(),
  cancellationWindowHours: z
    .number({ invalid_type_error: "Ingresá el plazo en horas" })
    .int("Ingresá una cantidad entera de horas")
    .min(0, "El plazo no puede ser negativo")
    .max(32767, "El plazo no puede superar las 32767 horas")
    .optional(),
  locationName: z.string().trim().max(255).nullable().optional(),
  locationAddress: z.string().trim().max(500).nullable().optional(),
  city: CITY.nullable().optional(),
  province: PROVINCE.nullable().optional(),
};
const AccountSettingsBase = createInsertSchema(Account, accountRefine).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  kind: true,
  clerkOrgId: true,
  ownerClerkUserId: true,
  // Paid access is set only from /admin; a barber must never extend their own.
  accessStatus: true,
  accessUntil: true,
  plan: true,
});
export const UpdateAccountSettingsSchema = AccountSettingsBase.partial();

const professionalRefine = {
  slug: SLUG,
  name: NAME,
  whatsapp: z.string().trim().max(32).nullable().optional(),
  photoPublicId: z.string().trim().max(255).nullable().optional(),
  bio: z.string().trim().max(BIO_MAX_LENGTH).nullable().optional(),
  transferAlias: z.string().trim().max(255).nullable().optional(),
  depositAmount: MONEY.nullable().optional(),
  minLeadMinutes: z.number().int().min(0).max(10080).optional(),
  cancellationNote: z.string().trim().max(1000).nullable().optional(),
};

// Update schemas are the create schemas made partial: createUpdateSchema would
// turn every refined field back into a required one.
const ProfessionalBase = createInsertSchema(
  Professional,
  professionalRefine,
).omit({ ...OMIT, clerkUserId: true });
export const UpdateProfessionalSchema = ProfessionalBase.partial();

// Caps that keep typos like $200.000.000 or a 24 h haircut out; the form's steppers share them.
export const SERVICE_MAX_DURATION_MIN = 480;
export const SERVICE_MAX_PRICE = 1_000_000;

// Spanish messages: the service form shows them as-is.
const serviceRefine = {
  name: nameField("Ingresá el nombre del servicio", "Máximo 255 caracteres"),
  durationMin: z
    .number({ invalid_type_error: "Ingresá la duración en minutos" })
    .int("Ingresá la duración en minutos")
    .min(1, "La duración debe ser de al menos 1 minuto")
    .max(SERVICE_MAX_DURATION_MIN, "La duración no puede superar las 8 horas"),
  price: moneyField({
    type: "Ingresá el precio",
    int: "Ingresá el precio en pesos, sin centavos",
    min: "El precio no puede ser negativo",
  }).max(SERVICE_MAX_PRICE, "El precio no puede superar $ 1.000.000"),
};
const ServiceBase = createInsertSchema(Service, serviceRefine).omit(OMIT_OWNED);
export const CreateServiceSchema = ServiceBase;
export const UpdateServiceSchema = ServiceBase.partial();

const weeklyRefine = {
  dayOfWeek: z.number().int().min(0).max(6),
  startMinute: MINUTE_OF_DAY,
  endMinute: MINUTE_OF_DAY,
};
const endAfterStart = {
  message: "La hora de fin debe ser posterior a la de inicio",
  path: ["endMinute"],
};

const WeeklyScheduleBase = createInsertSchema(
  WeeklySchedule,
  weeklyRefine,
).omit(OMIT_OWNED);
export const CreateWeeklyScheduleSchema = WeeklyScheduleBase.refine(
  (v) => v.endMinute > v.startMinute,
  endAfterStart,
);

const exceptionRefine = {
  note: z.string().trim().max(1000).nullable().optional(),
};
const endsAfterStarts = {
  message: "El fin debe ser posterior al inicio",
  path: ["endsAt"],
};

const ScheduleExceptionBase = createInsertSchema(
  ScheduleException,
  exceptionRefine,
).omit(OMIT_OWNED);
export const CreateScheduleExceptionSchema = ScheduleExceptionBase.refine(
  (v) => v.endsAt > v.startsAt,
  endsAfterStarts,
);

/** Slug is not editable after onboarding: changing it would break shared links. */
export const UpdateProfileSchema = UpdateProfessionalSchema.pick({
  name: true,
  minLeadMinutes: true,
  transferAlias: true,
  depositAmount: true,
  cancellationNote: true,
});

/** Blank optional text becomes absent, so the DB stores NULL instead of "". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((v) => v || undefined)
    .optional();

/** Argentine mobile, normalized to the `wa.me` form (`549` + 10 digits). */
const WHATSAPP = z
  .string()
  .trim()
  .min(1, "Ingresá tu WhatsApp")
  .transform((value, ctx) => {
    const normalized = normalizeArgentineWhatsapp(value);
    if (normalized) return normalized;
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        "Escribí tu número sin el 0 y sin el 15, por ejemplo 2984 123456",
    });
    return z.NEVER;
  });

/**
 * Onboarding of an individual barber: kind, Clerk ids and timezone (DB default,
 * Argentina) are set by the server. Messages are Spanish: the form shows them as-is.
 * Reserved slugs are rejected by the service, which owns that user-facing message.
 */
export const OnboardSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Ingresá tu nombre")
    .max(255, "Máximo 255 caracteres"),
  slug: z
    .string()
    .trim()
    .min(1, "Elegí tu link")
    .max(SLUG_MAX_LENGTH, `Máximo ${SLUG_MAX_LENGTH} caracteres`)
    .refine(
      (v) => slugProblem(v) !== "invalid",
      "Usá solo minúsculas, números y guiones",
    ),
  whatsapp: WHATSAPP,
  phoneProofToken: z.string().min(20).max(200).optional(),
  city: CITY,
  province: PROVINCE,
  locationAddress: z
    .string()
    .trim()
    .min(5, "Ingresá la dirección donde atendés")
    .max(500, "Máximo 500 caracteres"),
  locationName: optionalText(255),
  bio: optionalText(BIO_MAX_LENGTH),
  photoPublicId: z.string().trim().min(1, "Subí tu foto").max(255),
});

/** Profile edit: the onboarding fields minus the slug (shared links would break) and the photo (own procedure). */
export const EditProfileSchema = OnboardSchema.omit({
  slug: true,
  photoPublicId: true,
});

/** BCRA transfer alias: 6 to 20 letters (no ñ or accents), digits, dots or hyphens. */
const TRANSFER_ALIAS = /^[A-Za-z0-9.-]{6,20}$/;

/**
 * Ajustes → Seña. Deposits are opt-in; for transfers the amount and alias the
 * client sees are required (the DB check `professional_deposit_transfer_terms` agrees).
 */
export const DepositSettingsSchema = z
  .object({
    depositMode: z.enum(depositMode.enumValues),
    depositAmount: MONEY.nullable(),
    transferAlias: z
      .string()
      .trim()
      .max(255, "Máximo 255 caracteres")
      .nullable()
      .transform((value) => (value === "" ? null : value)),
    // Today's choices apply only while on: a stored older hold must not block turning off.
    holdMinutes: z
      .number()
      .int("Elegí un plazo de 15, 30, 60 o 120 minutos.")
      .min(1, "Elegí un plazo de 15, 30, 60 o 120 minutos.")
      .max(1440, "Elegí un plazo de 15, 30, 60 o 120 minutos."),
  })
  .superRefine((value, ctx) => {
    if (value.depositMode !== "transfer") return;
    if (!DEPOSIT_HOLD_MINUTES.some((minutes) => minutes === value.holdMinutes))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["holdMinutes"],
        message: "Elegí un plazo de 15, 30, 60 o 120 minutos.",
      });
    if (!value.depositAmount)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["depositAmount"],
        message: "Ingresá el monto de la seña",
      });
    if (!value.transferAlias)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["transferAlias"],
        message: "Ingresá el alias para transferencias",
      });
    else if (!TRANSFER_ALIAS.test(value.transferAlias))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["transferAlias"],
        message:
          "El alias tiene entre 6 y 20 caracteres: letras, números, puntos o guiones",
      });
  });

/**
 * The save also names the mode the screen loaded (`savedMode`): a tab left open
 * from before a change elsewhere must not switch deposits back silently.
 */
export const UpdateDepositSchema = DepositSettingsSchema.and(
  z.object({ savedMode: z.enum(depositMode.enumValues) }),
);

export const UpdatePhotoSchema = OnboardSchema.pick({ photoPublicId: true });

/** A gallery photo the barber just uploaded (its Cloudinary public id). */
export const AddGalleryPhotoSchema = z.object({
  publicId: z.string().trim().min(1).max(255),
});
export const RemoveGalleryPhotoSchema = z.object({ id: z.string().uuid() });

/** Loose on purpose: a malformed slug is answered with `reason: "invalid"`, not an error. */
export const CheckSlugSchema = z.object({ slug: z.string().max(100) });

// Activation has its own procedure, so `isActive` is not editable via update.
export const UpdateServiceInputSchema = z.object({
  id: z.string().uuid(),
  data: UpdateServiceSchema.omit({ isActive: true }),
});
export const SetServiceActiveSchema = z.object({
  id: z.string().uuid(),
  isActive: z.boolean(),
});

/** Replaces the caller's whole week. 70 rows = 7 days x 10 shifts, a generous cap. */
export const SetWeeklyScheduleSchema = z.object({
  rows: z.array(CreateWeeklyScheduleSchema).max(70),
});

/** Exceptions overlapping the half-open range [from, to). */
export const ListScheduleExceptionsSchema = z
  .object({ from: z.date(), to: z.date() })
  .refine((v) => v.to > v.from, {
    message: "El fin del rango debe ser posterior al inicio",
    path: ["to"],
  });

export const DeleteScheduleExceptionSchema = z.object({
  id: z.string().uuid(),
});

/** A real calendar day, "YYYY-MM-DD" (the local day of the account's timezone). */
const CALENDAR_DAY = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "La fecha no es válida")
  .refine((v) => {
    const [y = 0, m = 0, d = 0] = v.split("-").map(Number);
    const utc = new Date(Date.UTC(y, m - 1, d));
    return utc.getUTCMonth() === m - 1 && utc.getUTCDate() === d;
  }, "La fecha no es válida");

export const BookingDaySchema = z.object({ date: CALENDAR_DAY });

/** Duration of a manual appointment, in minutes (blocks are not limited). */
export const BookingDurationSchema = z
  .number()
  .min(5, "La duración mínima es de 5 minutos")
  .max(720, "La duración máxima es de 720 minutos");

/** Manual block of time. Status, kind and owner ids are set by the server. */
export const CreateBlockSchema = z
  .object({
    startsAt: z.date(),
    endsAt: z.date(),
    note: optionalText(500),
  })
  .refine((v) => v.endsAt > v.startsAt, endsAfterStarts);

/** Appointment the barber enters by hand; the end comes from the service duration. */
export const CreateAppointmentSchema = z.object({
  serviceId: z.string().uuid(),
  startsAt: z.date(),
  clientName: z
    .string()
    .trim()
    .min(1, "Ingresá el nombre del cliente")
    .max(255, "Máximo 255 caracteres"),
  clientPhone: optionalText(50),
  /** What a confirmation card showed: saving is refused if the visit ended since then. */
  historical: z.boolean().optional(),
});

export const CANCELLATION_REASON_MAX_LENGTH = 200;
export const CancellationReasonSchema = z
  .string()
  .trim()
  .max(
    CANCELLATION_REASON_MAX_LENGTH,
    `Máximo ${CANCELLATION_REASON_MAX_LENGTH} caracteres`,
  )
  .refine(
    (reason) => !/www\.|:\/\//i.test(reason),
    "El motivo no puede tener links.",
  )
  .transform((reason) => reason.replace(/\s+/g, " ") || undefined)
  .optional();

export const CancelBookingSchema = z.object({
  id: z.string().uuid(),
  reason: CancellationReasonSchema,
});

export const DepositRejectionReasonSchema = z.enum([
  "not_received",
  "wrong_amount",
  "unreadable",
  "other",
]);
export type DepositRejectionReason = z.infer<
  typeof DepositRejectionReasonSchema
>;
export const DepositBookingSchema = z.object({ bookingId: z.string().uuid() });
export const ResolveDepositSchema = DepositBookingSchema.extend({
  receiptRevision: z.string().regex(/^[a-f0-9]{32}$/),
});
export const RejectDepositSchema = ResolveDepositSchema.extend({
  reason: DepositRejectionReasonSchema,
});

/** The barber reminded the client from their own WhatsApp. */
export const MarkReminderSentSchema = z.object({ id: z.string().uuid() });

/** Attendance of a started appointment: came (`completed`) or not (`no_show`). */
export const MarkAttendanceSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(["completed", "no_show"]),
});

const MAX_STATS_DAYS = 366;

/** No-show stats for the local days [from, to) of the account zone, at most a year. */
export const AttendanceStatsSchema = z
  .object({ from: CALENDAR_DAY, to: CALENDAR_DAY })
  .refine((v) => v.to > v.from, {
    message: "El fin del rango debe ser posterior al inicio",
    path: ["to"],
  })
  // The stats load every row of the range in memory: keep it to a year.
  .refine(
    (v) =>
      Date.parse(`${v.to}T00:00:00Z`) - Date.parse(`${v.from}T00:00:00Z`) <=
      MAX_STATS_DAYS * 86_400_000,
    {
      message: `El rango puede ser de hasta ${MAX_STATS_DAYS} días`,
      path: ["to"],
    },
  );

/**
 * Public booking (no session). The slug and the token are the only keys a
 * visitor holds; every other id is resolved server-side.
 */
export const PublicProfileSchema = z.object({
  slug: z.string().trim().min(1).max(100),
});

export const PublicSlotsSchema = PublicProfileSchema.extend({
  serviceId: z.string().uuid(),
  date: CALENDAR_DAY,
});

/** A client can book from today up to this many days ahead (account zone). */
export const BOOKING_HORIZON_DAYS = 60;

/** How the professional closed a copilot card; the usage id comes with the card. */
export const ResolveCopilotAnswerSchema = z
  .object({
    usageId: z.string().uuid(),
    resolution: z.enum(agendaCopilotResolution.enumValues),
  })
  .strict();

/** Past the plan's copilot calls this UTC month (`PLAN_LIMITS`); the API enforces it, the sheet shows the message. */
export const COPILOT_CAP_MESSAGE =
  "Llegaste al límite de consultas del asistente de tu plan este mes. Se renuevan el 1.° del mes que viene.";

/** A week of free times; `weekStart` must be a Monday (checked by the service). */
export const PublicWeekSlotsSchema = PublicProfileSchema.extend({
  serviceId: z.string().uuid(),
  weekStart: CALENDAR_DAY,
});

export const PublicCreateBookingSchema = PublicProfileSchema.extend({
  proofToken: z.string().min(20).max(200).optional(),
  serviceId: z.string().uuid(),
  startsAt: z.date(),
  clientName: z
    .string()
    .trim()
    .min(1, "Ingresá tu nombre")
    .max(255, "Máximo 255 caracteres"),
  // Normalized to digits (`549...`): the per-phone booking limit compares it as is.
  clientPhone: WHATSAPP,
});

export const PublicRequestCodeSchema = PublicProfileSchema.extend({
  clientPhone: WHATSAPP,
});
export const PublicVerifyCodeSchema = PublicRequestCodeSchema.extend({
  code: z.string().regex(/^\d{6}$/, "Ingresá el código de 6 dígitos"),
});

/** `accessToken`: 32 random bytes in base64url = 43 chars; the bounds only cut garbage early. */
export const PublicBookingTokenSchema = z.object({
  token: z.string().min(20).max(200),
});

/** The service and barber are resolved from the private booking token. */
export const PublicRescheduleSlotsSchema = PublicBookingTokenSchema.extend({
  date: CALENDAR_DAY,
});
export const PublicRescheduleBookingSchema = PublicBookingTokenSchema.extend({
  startsAt: z.date(),
});

/**
 * Hosts of the browser push services (Chrome and Chromium browsers, Firefox,
 * Safari, Edge). The server POSTs to the endpoint on every notice, so any
 * other host would let a user point server-side requests at a host they pick.
 */
const PUSH_SERVICE_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /\.notify\.windows\.com$/,
];
const isPushServiceUrl = (value: string) => {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      PUSH_SERVICE_HOSTS.some((host) => host.test(url.hostname))
    );
  } catch {
    return false;
  }
};

/**
 * A browser push subscription (`PushSubscription.toJSON()` flattened). The
 * bounds only cut garbage early.
 */
export const PushSubscribeSchema = z.object({
  endpoint: z.string().url().max(2048).refine(isPushServiceUrl),
  p256dh: z.string().min(1).max(200),
  auth: z.string().min(1).max(100),
  userAgent: z.string().max(500).optional(),
});

export const PushUnsubscribeSchema = PushSubscribeSchema.pick({
  endpoint: true,
});

/** The client's device for the reminder of the booking that `token` opens. */
export const BookingReminderSubscribeSchema = PublicBookingTokenSchema.extend(
  PushSubscribeSchema.pick({ endpoint: true, p256dh: true, auth: true }).shape,
);

/**
 * "Avisame si se libera un turno": a client joins the barber's waitlist from
 * the public page. No date = any day; the push device is optional.
 */
export const JoinWaitlistSchema = PublicProfileSchema.extend({
  proofToken: z.string().min(20).max(200).optional(),
  clientName: z
    .string()
    .trim()
    .min(1, "Ingresá tu nombre")
    .max(255, "Máximo 255 caracteres"),
  // Normalized to digits (`549...`): a later booking is matched by it.
  clientPhone: WHATSAPP,
  preferredDate: CALENDAR_DAY.nullable(),
  preferredBand: z.enum(["morning", "afternoon", "any"]),
  device: PushSubscribeSchema.pick({
    endpoint: true,
    p256dh: true,
    auth: true,
  }).optional(),
});

/** The barber told a waiting client about a freed slot from their WhatsApp. */
export const MarkWaitlistNotifiedSchema = z.object({
  entryId: z.string().uuid(),
  startsAt: z.date(),
});

/** The notification list: newest first, continuing after the `cursor` row. */
export const ListNotificationsSchema = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(50).default(20),
});

export const MarkNotificationReadSchema = z.object({ id: z.string().uuid() });

/** Client keys are returned by booking.clients; ownership always comes from context. */
export const SaveClientNoteSchema = createInsertSchema(ClientNote, {
  clientKey: z
    .string()
    .min(1, "Elegí un cliente")
    .max(260, "La identificación del cliente no es válida"),
  note: z
    .string({ invalid_type_error: "Ingresá una nota" })
    .max(1000, "Máximo 1000 caracteres"),
}).pick({ clientKey: true, note: true });
export const ClientRecordSchema = SaveClientNoteSchema.pick({
  clientKey: true,
});

/** /admin actions on one account (the back office, `adminProcedure`). */
export const AdminAccountSchema = z.object({ accountId: z.string().uuid() });
export const AdminSetAccessUntilSchema = AdminAccountSchema.extend({
  accessUntil: z.date(),
});

/** The paid plan /admin sells; Free is derived from lapsed access, never set. */
export const AdminSetPlanSchema = AdminAccountSchema.extend({
  plan: z.enum(["basico", "pro"]),
});

export const SignupRequestPhoneCodeSchema = z.object({ whatsapp: WHATSAPP });
export const SignupVerifyPhoneCodeSchema = SignupRequestPhoneCodeSchema.extend({
  code: PublicVerifyCodeSchema.shape.code,
});
