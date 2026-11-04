import { createHealthRouter } from "./modules/health/health.router";
import { createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  health: createHealthRouter(),
});

// export type definition of API
export type AppRouter = typeof appRouter;
