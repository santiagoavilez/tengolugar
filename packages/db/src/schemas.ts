import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

import {
  Professional,
  ProfessionalService,
  ScheduleException,
  Service,
  Tenant,
  WeeklySchedule,
} from "./schema";

// Server-owned fields are never accepted from clients.
const OMIT = {
  id: true,
  tenantId: true,
  createdAt: true,
  updatedAt: true,
} as const;

const NAME = z.string().trim().min(1, "Name is required").max(255);
const SLUG = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9-]+$/, "Slug may only contain a-z, 0-9 and hyphens");
const MONEY = z.number().int().min(0);
const MINUTE_OF_DAY = z.number().int().min(0).max(1440);

const professionalRefine = {
  slug: SLUG,
  name: NAME,
  clerkUserId: z.string().max(255).nullable().optional(),
  whatsapp: z.string().trim().max(32).nullable().optional(),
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
).omit(OMIT);
export const CreateProfessionalSchema = ProfessionalBase;
export const UpdateProfessionalSchema = ProfessionalBase.partial();

const ServiceBase = createInsertSchema(Service, { name: NAME }).omit(OMIT);
export const CreateServiceSchema = ServiceBase;
export const UpdateServiceSchema = ServiceBase.partial();

const professionalServiceRefine = {
  professionalId: z.string().uuid(),
  serviceId: z.string().uuid(),
  durationMin: z.number().int().min(1).max(1440),
  price: MONEY,
};

const ProfessionalServiceBase = createInsertSchema(
  ProfessionalService,
  professionalServiceRefine,
).omit(OMIT);
export const CreateProfessionalServiceSchema = ProfessionalServiceBase;
// The (professional, service) pair is identity; only duration and price change.
export const UpdateProfessionalServiceSchema = ProfessionalServiceBase.omit({
  professionalId: true,
  serviceId: true,
}).partial();

const weeklyRefine = {
  professionalId: z.string().uuid(),
  dayOfWeek: z.number().int().min(0).max(6),
  startMinute: MINUTE_OF_DAY,
  endMinute: MINUTE_OF_DAY,
};
const endAfterStart = {
  message: "endMinute must be greater than startMinute",
  path: ["endMinute"],
};

const WeeklyScheduleBase = createInsertSchema(
  WeeklySchedule,
  weeklyRefine,
).omit(OMIT);
export const CreateWeeklyScheduleSchema = WeeklyScheduleBase.refine(
  (v) => v.endMinute > v.startMinute,
  endAfterStart,
);
export const UpdateWeeklyScheduleSchema = WeeklyScheduleBase.omit({
  professionalId: true,
})
  .partial()
  .refine(
    (v) =>
      v.startMinute === undefined ||
      v.endMinute === undefined ||
      v.endMinute > v.startMinute,
    endAfterStart,
  );

const exceptionRefine = {
  professionalId: z.string().uuid().nullable().optional(),
  note: z.string().trim().max(1000).nullable().optional(),
};
const endsAfterStarts = {
  message: "endsAt must be after startsAt",
  path: ["endsAt"],
};

const ScheduleExceptionBase = createInsertSchema(
  ScheduleException,
  exceptionRefine,
).omit(OMIT);
export const CreateScheduleExceptionSchema = ScheduleExceptionBase.refine(
  (v) => v.endsAt > v.startsAt,
  endsAfterStarts,
);
export const UpdateScheduleExceptionSchema = ScheduleExceptionBase.omit({
  professionalId: true,
})
  .partial()
  .refine(
    (v) =>
      v.startsAt === undefined ||
      v.endsAt === undefined ||
      v.endsAt > v.startsAt,
    endsAfterStarts,
  );

// --- Tenant bootstrap (the tenant is resolved from the Clerk org, never input).
const TIMEZONE = z.string().refine(
  (tz) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  },
  { message: "Invalid IANA timezone" },
);

const tenantRefine = {
  name: NAME,
  slug: SLUG,
  timezone: TIMEZONE.default("America/Argentina/Buenos_Aires"),
  slotStepMin: z.number().int().min(5).max(240).optional(),
  holdMinutes: z.number().int().min(1).max(1440).optional(),
};
const TenantBase = createInsertSchema(Tenant, tenantRefine).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  clerkOrgId: true,
});
export const CreateTenantSchema = TenantBase.omit({ holdMinutes: true });
// The slug is public identity and never changes after creation.
export const UpdateTenantSchema = TenantBase.omit({ slug: true }).partial();

// --- Generic admin inputs.
export const IdSchema = z.object({ id: z.string().uuid() });
export const SetActiveSchema = IdSchema.extend({ isActive: z.boolean() });
export const UpdateProfessionalInputSchema = IdSchema.extend({
  data: UpdateProfessionalSchema,
});
export const UpdateServiceInputSchema = IdSchema.extend({
  data: UpdateServiceSchema,
});
export const RemoveOfferingSchema = z.object({
  professionalId: z.string().uuid(),
  serviceId: z.string().uuid(),
});
export const ListOfferingsSchema = z
  .object({
    professionalId: z.string().uuid().optional(),
    serviceId: z.string().uuid().optional(),
  })
  .refine(
    (v) => (v.professionalId === undefined) !== (v.serviceId === undefined),
    {
      message: "Provide exactly one of professionalId or serviceId",
    },
  );
