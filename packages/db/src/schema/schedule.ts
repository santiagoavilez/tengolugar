import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgEnum,
  pgTable,
  smallint,
  text,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, id, timestamptz, updatedAt } from "./_common";
import { accountIdColumn, professionalFk } from "./catalog";

/**
 * Recurring availability. Minutes since local midnight, wall-clock in
 * Account.timezone. dayOfWeek: 0 = Sunday ... 6 = Saturday (JS getDay).
 * Several rows per day are allowed (split shifts).
 */
export const WeeklySchedule = pgTable(
  "weekly_schedule",
  {
    id: id(),
    accountId: accountIdColumn(),
    professionalId: uuid().notNull(),
    dayOfWeek: smallint().notNull(),
    startMinute: smallint().notNull(),
    endMinute: smallint().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    professionalFk("weekly_schedule_professional_fk", t),
    check("weekly_schedule_day_range", sql`${t.dayOfWeek} between 0 and 6`),
    check(
      "weekly_schedule_minute_range",
      sql`${t.startMinute} >= 0 and ${t.startMinute} < ${t.endMinute} and ${t.endMinute} <= 1440`,
    ),
  ],
).enableRLS();

export const scheduleExceptionKind = pgEnum("schedule_exception_kind", [
  "break",
  "day_off",
  "vacation",
]);

/** Absolute-instant time off for one barber. */
export const ScheduleException = pgTable(
  "schedule_exception",
  {
    id: id(),
    accountId: accountIdColumn(),
    professionalId: uuid().notNull(),
    startsAt: timestamptz().notNull(),
    endsAt: timestamptz().notNull(),
    kind: scheduleExceptionKind().notNull(),
    note: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    professionalFk("schedule_exception_professional_fk", t),
    index("schedule_exception_professional_starts_idx").on(
      t.professionalId,
      t.startsAt,
    ),
    check("schedule_exception_range", sql`${t.endsAt} > ${t.startsAt}`),
  ],
).enableRLS();
