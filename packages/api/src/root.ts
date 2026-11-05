import { createAccountRouter } from "./modules/account/account.router";
import { createBookingRouter } from "./modules/booking/booking.router";
import { createHealthRouter } from "./modules/health/health.router";
import { createScheduleRouter } from "./modules/schedule/schedule.router";
import { createServiceRouter } from "./modules/service/service.router";
import { createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  health: createHealthRouter(),
  account: createAccountRouter(),
  service: createServiceRouter(),
  schedule: createScheduleRouter(),
  booking: createBookingRouter(),
});

// export type definition of API
export type AppRouter = typeof appRouter;
