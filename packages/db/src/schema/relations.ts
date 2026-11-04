import { relations } from "drizzle-orm";

import { Booking } from "./booking";
import { Professional, ProfessionalService, Service } from "./catalog";
import { ScheduleException, WeeklySchedule } from "./schedule";
import { Tenant } from "./tenant";

export const TenantRelations = relations(Tenant, ({ many }) => ({
  professionals: many(Professional),
  services: many(Service),
}));

export const ProfessionalRelations = relations(
  Professional,
  ({ one, many }) => ({
    tenant: one(Tenant, {
      fields: [Professional.tenantId],
      references: [Tenant.id],
    }),
    services: many(ProfessionalService),
    weeklySchedules: many(WeeklySchedule),
    scheduleExceptions: many(ScheduleException),
    bookings: many(Booking),
  }),
);

export const ServiceRelations = relations(Service, ({ many }) => ({
  professionals: many(ProfessionalService),
}));

export const ProfessionalServiceRelations = relations(
  ProfessionalService,
  ({ one }) => ({
    professional: one(Professional, {
      fields: [ProfessionalService.professionalId],
      references: [Professional.id],
    }),
    service: one(Service, {
      fields: [ProfessionalService.serviceId],
      references: [Service.id],
    }),
  }),
);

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
