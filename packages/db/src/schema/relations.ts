import { relations } from "drizzle-orm";

import { Account } from "./account";
import { Booking } from "./booking";
import { Professional, Service } from "./catalog";
import { ScheduleException, WeeklySchedule } from "./schedule";

export const AccountRelations = relations(Account, ({ many }) => ({
  professionals: many(Professional),
}));

export const ProfessionalRelations = relations(
  Professional,
  ({ one, many }) => ({
    account: one(Account, {
      fields: [Professional.accountId],
      references: [Account.id],
    }),
    services: many(Service),
    weeklySchedules: many(WeeklySchedule),
    scheduleExceptions: many(ScheduleException),
    bookings: many(Booking),
  }),
);

export const ServiceRelations = relations(Service, ({ one }) => ({
  professional: one(Professional, {
    fields: [Service.professionalId],
    references: [Professional.id],
  }),
}));

export const WeeklyScheduleRelations = relations(WeeklySchedule, ({ one }) => ({
  professional: one(Professional, {
    fields: [WeeklySchedule.professionalId],
    references: [Professional.id],
  }),
}));

export const ScheduleExceptionRelations = relations(
  ScheduleException,
  ({ one }) => ({
    professional: one(Professional, {
      fields: [ScheduleException.professionalId],
      references: [Professional.id],
    }),
  }),
);

export const BookingRelations = relations(Booking, ({ one }) => ({
  professional: one(Professional, {
    fields: [Booking.professionalId],
    references: [Professional.id],
  }),
  service: one(Service, {
    fields: [Booking.serviceId],
    references: [Service.id],
  }),
}));
