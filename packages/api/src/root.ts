import { createAccountRouter } from "./modules/account/account.router";
import { createHealthRouter } from "./modules/health/health.router";
import { createServiceRouter } from "./modules/service/service.router";
import { createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  health: createHealthRouter(),
  account: createAccountRouter(),
  service: createServiceRouter(),
});

// export type definition of API
export type AppRouter = typeof appRouter;
