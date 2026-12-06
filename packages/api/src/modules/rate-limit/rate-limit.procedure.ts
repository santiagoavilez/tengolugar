import { db } from "@acme/db/client";

import type { RateLimitRule } from "./rate-limit.service";
import { protectedProcedure, publicProcedure } from "../../trpc";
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

/**
 * `protectedProcedure` that counts one hit of `rule` per signed-in Clerk user.
 * For signed-in mutations that cost money (a paid WhatsApp code per call).
 */
export const userRateLimitedProcedure = (rule: RateLimitRule) =>
  protectedProcedure.use(async ({ ctx, next }) => {
    await checkUserRateLimit(rule, ctx.auth.userId);
    return next();
  });

export const checkUserRateLimit = (rule: RateLimitRule, userId: string) =>
  rateLimit.check(rule, `user:${userId}`);

/** For the daily cron route. */
export const purgeRateLimits = () => rateLimit.purge();
