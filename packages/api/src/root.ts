import { createAccountRouter } from "./modules/account/account.router";
import { createAdminRouter } from "./modules/admin/admin.router";
import { createBookingReminderRouter } from "./modules/booking-reminder/booking-reminder.router";
import { createBookingRouter } from "./modules/booking/booking.router";
import { createClientsRouter } from "./modules/clients/clients.router";
import { createDemoRouter } from "./modules/demo/demo.router";
import { createDepositRouter } from "./modules/deposit/deposit.router";
import { createGalleryRouter } from "./modules/gallery/gallery.router";
import { createHealthRouter } from "./modules/health/health.router";
import { createNotificationRouter } from "./modules/notification/notification.router";
import { createPublicBookingRouter } from "./modules/public-booking/public-booking.router";
import { createPushRouter } from "./modules/push/push.router";
import { createScheduleRouter } from "./modules/schedule/schedule.router";
import { createServiceRouter } from "./modules/service/service.router";
import { createWaitlistRouter } from "./modules/waitlist/waitlist.router";
import { createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  health: createHealthRouter(),
  account: createAccountRouter(),
  service: createServiceRouter(),
  schedule: createScheduleRouter(),
  booking: createBookingRouter(),
  deposit: createDepositRouter(),
  clients: createClientsRouter(),
  publicBooking: createPublicBookingRouter(),
  bookingReminder: createBookingReminderRouter(),
  push: createPushRouter(),
  notification: createNotificationRouter(),
  waitlist: createWaitlistRouter(),
  demo: createDemoRouter(),
  gallery: createGalleryRouter(),
  admin: createAdminRouter(),
});

// export type definition of API
export type AppRouter = typeof appRouter;
