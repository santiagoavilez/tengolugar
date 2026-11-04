import { createHealthRouter } from "./modules/health/health.router";
import { createProfessionalRouter } from "./modules/professional/professional.router";
import { createServiceRouter } from "./modules/service/service.router";
import { createTenantRouter } from "./modules/tenant/tenant.router";
import { createTRPCRouter } from "./trpc";

export const appRouter = createTRPCRouter({
  health: createHealthRouter(),
  tenant: createTenantRouter(),
  professional: createProfessionalRouter(),
  service: createServiceRouter(),
});

// export type definition of API
export type AppRouter = typeof appRouter;
