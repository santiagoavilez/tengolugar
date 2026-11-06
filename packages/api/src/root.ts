import { createAccountRouter } from "./modules/account/account.router";
import { createBookingRouter } from "./modules/booking/booking.router";
import { createHealthRouter } from "./modules/health/health.router";
import { createPublicBookingRouter } from "./modules/public-booking/public-booking.router";
import { createPushRouter } from "./modules/push/push.router";
import { createScheduleRouter } from "./modules/schedule/schedule.router";
import { createServiceRouter } from "./modules/service/service.router";
import { createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  health: createHealthRouter(),
  account: createAccountRouter(),
  service: createServiceRouter(),
  schedule: createScheduleRouter(),
  booking: createBookingRouter(),
  publicBooking: createPublicBookingRouter(),
  push: createPushRouter(),
});

// export type definition of API
export type AppRouter = typeof appRouter;
