/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-argument -- test helper: procedures are called loosely, as the router tests always did */
import type { TRPCRouterRecord } from "@trpc/server";

import type { TRPCContext } from "../trpc";
import { createCallerFactory, createTRPCRouter } from "../trpc";

/** What the mocked account repository resolves for a signed-in professional. */
export const professionalContext = {
  // Far-future access: the read-only gate never fires unless a test says so.
  account: {
    id: "acc_1",
    accessStatus: "active",
    accessUntil: new Date("2999-01-01T00:00:00Z"),
  },
  professional: { id: "pro_1" },
};

/** A caller for one router as a Clerk user (null = signed out). */
export const callerAs = (name: string, router: TRPCRouterRecord) => {
  const createCaller = createCallerFactory(
    createTRPCRouter({ [name]: router }),
  );
  return (
    userId: string | null,
    context?: Pick<TRPCContext, "selectAgendaSchedule">,
  ): any => createCaller({ auth: { userId }, db: {}, ...context } as any)[name];
};
