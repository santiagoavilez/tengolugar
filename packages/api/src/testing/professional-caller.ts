import type { TRPCRouterRecord } from "@trpc/server";

import { createCallerFactory, createTRPCRouter } from "../trpc";

/** What the mocked account repository resolves for a signed-in professional. */
export const professionalContext = {
  account: { id: "acc_1" },
  professional: { id: "pro_1" },
};

/** A caller factory for one router, as a Clerk user (or signed out with null). */
export const callerAs = (name: string, router: TRPCRouterRecord) => {
  const createCaller = createCallerFactory(
    createTRPCRouter({ [name]: router }),
  );
  return (userId: string | null): any =>
    (createCaller({ auth: { userId }, db: {} } as any) as any)[name];
};
