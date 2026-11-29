import { z } from "zod";

import {
  CreateServiceSchema,
  CreateWeeklyScheduleSchema,
  OnboardSchema,
  SetWeeklyScheduleSchema,
} from "@acme/db";

export const DRAFT_KEY = "tl_onboarding_draft_v1";

export const DraftNameSchema = OnboardSchema.shape.name;
export const DraftServiceSchema = CreateServiceSchema.pick({
  name: true,
  durationMin: true,
  price: true,
}).partial({ price: true });

function weeklyInput(hours: {
  days: number[];
  startMinute: number;
  endMinute: number;
}) {
  return {
    rows: hours.days.map((dayOfWeek) => ({
      dayOfWeek,
      startMinute: hours.startMinute,
      endMinute: hours.endMinute,
    })),
  };
}

export const DraftHoursSchema = z
  .object({
    days: z
      .array(z.number())
      .min(1, "Elegí al menos un día")
      .max(7)
      .refine((days) => new Set(days).size === days.length),
    startMinute: z.number(),
    endMinute: z.number(),
  })
  .refine(
    (hours) =>
      weeklyInput(hours).rows.every(
        (row) => CreateWeeklyScheduleSchema.safeParse(row).success,
      ),
    "Ingresá un horario de inicio y uno de fin posterior",
  );

const DraftSchema = z
  .object({
    version: z.literal(1),
    name: DraftNameSchema,
    service: DraftServiceSchema.optional(),
    hours: DraftHoursSchema.optional(),
  })
  .refine((draft) => !draft.hours || !!draft.service);

export type OnboardingDraft = z.infer<typeof DraftSchema>;
type GetStorage = () => Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Report = (error: unknown) => void;
type DraftRead =
  | { status: "missing" }
  | { status: "invalid" | "unavailable"; error: unknown }
  | { status: "valid"; draft: OnboardingDraft };

export function readDraft(getStorage: GetStorage): DraftRead {
  let raw: string | null;
  try {
    raw = getStorage().getItem(DRAFT_KEY);
  } catch (error) {
    return { status: "unavailable", error };
  }
  if (raw === null) return { status: "missing" };

  try {
    const parsed = DraftSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return { status: "valid", draft: parsed.data };
  } catch {
    // JSON parse errors can include the original text, which is not telemetry.
  }
  return { status: "invalid", error: new Error("Invalid onboarding draft") };
}

export function saveDraft(getStorage: GetStorage, draft: OnboardingDraft) {
  try {
    getStorage().setItem(DRAFT_KEY, JSON.stringify(DraftSchema.parse(draft)));
    return true;
  } catch {
    return false;
  }
}

function reportFailure(report: Report | undefined, error: unknown) {
  try {
    report?.(error);
  } catch {
    // Telemetry must not interrupt onboarding either.
  }
}

export function clearDraft(getStorage: GetStorage, report?: Report) {
  try {
    getStorage().removeItem(DRAFT_KEY);
  } catch (error) {
    reportFailure(report, error);
  }
}

export async function hydrateDraft({
  getStorage,
  createService,
  setWeekly,
  report,
}: {
  getStorage: GetStorage;
  createService: (
    input: z.input<typeof CreateServiceSchema>,
  ) => Promise<unknown>;
  setWeekly: (
    input: z.input<typeof SetWeeklyScheduleSchema>,
  ) => Promise<unknown>;
  report: Report;
}): Promise<boolean> {
  const result = readDraft(getStorage);
  if (result.status === "missing") return false;
  if (result.status !== "valid") {
    reportFailure(report, result.error);
    if (result.status === "invalid") clearDraft(getStorage, report);
    return false;
  }

  const { service, hours } = result.draft;
  if (!service || !hours) {
    clearDraft(getStorage, report);
    return false;
  }

  try {
    const rows = SetWeeklyScheduleSchema.parse(weeklyInput(hours));
    await createService({ ...service, price: service.price ?? 0 });
    await setWeekly(rows);
  } catch (error) {
    reportFailure(report, error);
    return false;
  }

  clearDraft(getStorage, report);
  return true;
}
