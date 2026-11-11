import type { TRPCRouterRecord } from "@trpc/server";
import { createClerkClient } from "@clerk/backend";

import { db } from "@acme/db/client";

import { demoUserId } from "../../lib/demo";
import { rateLimitedProcedure } from "../rate-limit/rate-limit.procedure";
import { RATE_LIMITS } from "../rate-limit/rate-limit.service";
import { createDemoRepository } from "./demo.repository";
import { createDemoService } from "./demo.service";

// Env is read here, not in the Next app: this package has no access to `~/env`.
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

const demo = createDemoService({
  repository: createDemoRepository(db),
  demoUserId,
  createSignInToken: async (userId) => {
    // Short-lived: it is used right away by /probar, never stored.
    const { token } = await clerk.signInTokens.createSignInToken({
      userId,
      expiresInSeconds: 60,
    });
    return token;
  },
});

/** For the nightly cron route: reseed the demo barber. */
export const resetDemo = () => demo.reset();

export const createDemoRouter = () =>
  ({
    // Public on purpose: it is the "try the panel" button. It takes no input.
    startSession: rateLimitedProcedure(RATE_LIMITS.demoSession).mutation(() =>
      demo.startSession(),
    ),
  }) satisfies TRPCRouterRecord;
