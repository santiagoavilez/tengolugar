import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

import {
  Account,
  Professional,
  ScheduleException,
  Service,
  WeeklySchedule,
} from "./schema";

// Server-owned fields are never accepted from clients. Ownership (account and
// barber) is always resolved from the Clerk session, never from input.
const OMIT = {
  id: true,
  accountId: true,
  createdAt: true,
  updatedAt: true,
} as const;
const OMIT_OWNED = { ...OMIT, professionalId: true } as const;

const NAME = z.string().trim().min(1, "Name is required").max(255);
const SLUG = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[a-z0-9-]+$/, "Slug may only contain a-z, 0-9 and hyphens");
const MONEY = z.number().int().min(0);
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

// Account settings only: kind and Clerk ids are set by onboarding code.
const accountRefine = {
  name: NAME,
  timezone: IANA_TIMEZONE.optional(),
  slotStepMin: z.number().int().min(5).max(240).optional(),
  holdMinutes: z.number().int().min(1).max(1440).optional(),
  locationName: z.string().trim().max(255).nullable().optional(),
  locationAddress: z.string().trim().max(500).nullable().optional(),
};
const AccountSettingsBase = createInsertSchema(Account, accountRefine).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  kind: true,
  clerkOrgId: true,
  ownerClerkUserId: true,
});
export const CreateAccountSettingsSchema = AccountSettingsBase;
export const UpdateAccountSettingsSchema = AccountSettingsBase.partial();

const professionalRefine = {
  slug: SLUG,
  name: NAME,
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
).omit({ ...OMIT, clerkUserId: true });
export const CreateProfessionalSchema = ProfessionalBase;
export const UpdateProfessionalSchema = ProfessionalBase.partial();

const serviceRefine = {
  name: NAME,
  durationMin: z.number().int().min(1).max(1440),
  price: MONEY,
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
  message: "endMinute must be greater than startMinute",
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
export const UpdateWeeklyScheduleSchema = WeeklyScheduleBase.partial().refine(
  (v) =>
    v.startMinute === undefined ||
    v.endMinute === undefined ||
    v.endMinute > v.startMinute,
  endAfterStart,
);

const exceptionRefine = {
  note: z.string().trim().max(1000).nullable().optional(),
};
const endsAfterStarts = {
  message: "endsAt must be after startsAt",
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
export const UpdateScheduleExceptionSchema =
  ScheduleExceptionBase.partial().refine(
    (v) =>
      v.startsAt === undefined ||
      v.endsAt === undefined ||
      v.endsAt > v.startsAt,
    endsAfterStarts,
  );

/** Slug is not editable after onboarding: changing it would break shared links. */
export const UpdateProfileSchema = UpdateProfessionalSchema.pick({
  name: true,
  whatsapp: true,
  minLeadMinutes: true,
  transferAlias: true,
  depositAmount: true,
  cancellationNote: true,
});

/** Onboarding of an individual barber: kind and Clerk ids are set by the server. */
export const OnboardSchema = z.object({
  name: NAME,
  slug: SLUG,
  timezone: IANA_TIMEZONE.default("America/Argentina/Buenos_Aires"),
  whatsapp: professionalRefine.whatsapp,
  locationName: accountRefine.locationName,
  locationAddress: accountRefine.locationAddress,
});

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
    message: "to must be after from",
    path: ["to"],
  });

export const DeleteScheduleExceptionSchema = z.object({
  id: z.string().uuid(),
});
