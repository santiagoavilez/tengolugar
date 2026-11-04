import { sql } from "drizzle-orm";
import {
  check,
  pgEnum,
  pgTable,
  smallint,
  text,
  uuid,
} from "drizzle-orm/pg-core";

import { createdAt, id, timestamptz, updatedAt } from "./_common";
import { Professional, tenantIdColumn } from "./catalog";

/**
 * Recurring availability. Minutes since local midnight, wall-clock in
 * Tenant.timezone. dayOfWeek: 0 = Sunday ... 6 = Saturday (JS getDay).
 * Several rows per day are allowed (split shifts).
 */
export const WeeklySchedule = pgTable(
  "weekly_schedule",
  {
    id: id(),
    tenantId: tenantIdColumn(),
    professionalId: uuid()
      .notNull()
      .references(() => Professional.id, { onDelete: "restrict" }),
    dayOfWeek: smallint().notNull(),
    startMinute: smallint().notNull(),
    endMinute: smallint().notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check("weekly_schedule_day_range", sql`${t.dayOfWeek} between 0 and 6`),
    check(
      "weekly_schedule_minute_range",
      sql`${t.startMinute} >= 0 and ${t.startMinute} < ${t.endMinute} and ${t.endMinute} <= 1440`,
    ),
  ],
);

export const scheduleExceptionKind = pgEnum("schedule_exception_kind", [
  "break",
  "day_off",
  "vacation",
]);

/** Absolute-instant time off. professionalId null = the whole shop. */
export const ScheduleException = pgTable(
  "schedule_exception",
  {
    id: id(),
    tenantId: tenantIdColumn(),
    professionalId: uuid().references(() => Professional.id, {
      onDelete: "restrict",
    }),
    startsAt: timestamptz().notNull(),
    endsAt: timestamptz().notNull(),
    kind: scheduleExceptionKind().notNull(),
    note: text(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [check("schedule_exception_range", sql`${t.endsAt} > ${t.startsAt}`)],
);
