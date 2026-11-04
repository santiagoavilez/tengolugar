import { createAccountRouter } from "./modules/account/account.router";
import { createHealthRouter } from "./modules/health/health.router";
import { createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  health: createHealthRouter(),
  account: createAccountRouter(),
});

// export type definition of API
export type AppRouter = typeof appRouter;
