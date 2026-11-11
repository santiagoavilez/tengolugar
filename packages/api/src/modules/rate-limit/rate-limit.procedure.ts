import { db } from "@acme/db/client";

import type { RateLimitRule } from "./rate-limit.service";
import { publicProcedure } from "../../trpc";
import { createRateLimitRepository } from "./rate-limit.repository";
import { createRateLimitService } from "./rate-limit.service";

const rateLimit = createRateLimitService({
  repository: createRateLimitRepository(db),
  now: () => new Date(),
});

/**
 * `publicProcedure` that counts one hit of `rule` for the caller's IP and
 * refuses once it is over the limit. Every public MUTATION must use it.
 */
export const rateLimitedProcedure = (rule: RateLimitRule) =>
  publicProcedure.use(async ({ ctx, next }) => {
    await rateLimit.check(rule, ctx.ip);
    return next();
  });

/** For the daily cron route. */
export const purgeRateLimits = () => rateLimit.purge();
