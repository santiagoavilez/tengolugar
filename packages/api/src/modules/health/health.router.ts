import type { TRPCRouterRecord } from "@trpc/server";

import { publicProcedure } from "../../trpc";
import { createHealthService } from "./health.service";

// Dependencies are wired at module top-level; the router stays thin.
const service = createHealthService({ now: () => new Date() });

export const createHealthRouter = () =>
  ({
    check: publicProcedure.query(() => service.check()),
  }) satisfies TRPCRouterRecord;
