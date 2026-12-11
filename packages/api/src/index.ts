import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

import type { AppRouter } from "./root";
import { isAdminUser } from "./lib/admin";
import {
  runDepositHoldJob,
  sendDueReminders,
} from "./modules/booking-reminder/booking-reminder.router";
import { purgeCopilotTraces } from "./modules/booking/booking.router";
import { resetDemo } from "./modules/demo/demo.router";
import { openDepositProof } from "./modules/deposit/deposit.router";
import { pruneDepositProofs } from "./modules/deposit/prune-deposit-proofs";
import { retryPhotoDeletions } from "./modules/photo-deletion/photo-deletion.router";
import {
  checkClientDepositProofRateLimit,
  checkDepositProofRateLimit,
  openClientDepositProof,
  uploadDepositProof,
} from "./modules/public-booking/public-booking.router";
import { purgeRateLimits } from "./modules/rate-limit/rate-limit.procedure";
import { expireWaitlist } from "./modules/waitlist/waitlist.router";
import { appRouter } from "./root";
import { createCallerFactory, createTRPCClerkContext } from "./trpc";

/**
 * Server-side caller for the tRPC API.
 * @example
 * const caller = createCaller(await createTRPCClerkContext());
 * const res = await caller.health.check();
 */
const createCaller = createCallerFactory(appRouter);

/** Inference helper for router inputs, e.g. `RouterInputs["health"]["check"]`. */
type RouterInputs = inferRouterInputs<AppRouter>;

/** Inference helper for router outputs, e.g. `RouterOutputs["health"]["check"]`. */
type RouterOutputs = inferRouterOutputs<AppRouter>;

// NOTE: the capability map is intentionally NOT re-exported here. Client code
// imports it from `@acme/api/capabilities` (a pure module) so the client bundle
// never pulls `appRouter`, the DB client or the Clerk server SDK.

export {
  appRouter,
  checkClientDepositProofRateLimit,
  checkDepositProofRateLimit,
  createCaller,
  createTRPCClerkContext,
  expireWaitlist,
  isAdminUser,
  openClientDepositProof,
  openDepositProof,
  pruneDepositProofs,
  purgeCopilotTraces,
  purgeRateLimits,
  resetDemo,
  retryPhotoDeletions,
  runDepositHoldJob,
  sendDueReminders,
  uploadDepositProof,
};
export type { AppRouter, RouterInputs, RouterOutputs };
export { isAgendaCopilotEnabled } from "./modules/booking/agenda-copilot-config";
