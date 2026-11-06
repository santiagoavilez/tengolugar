import type { TRPCRouterRecord } from "@trpc/server";

import { PushSubscribeSchema, PushUnsubscribeSchema } from "@acme/db";
import { db } from "@acme/db/client";

import type { BarberNotifier } from "./push.service";
import { createWebPushSender } from "../../lib/web-push-sender";
import { professionalProcedure } from "../../trpc";
import { createPushRepository } from "./push.repository";
import { createPushService } from "./push.service";

// All three or nothing: without keys push is off (no hardcoded fallback key).
const keys = (() => {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey && privateKey && subject
    ? { publicKey, privateKey, subject }
    : null;
})();

const push = createPushService({
  repository: createPushRepository(db),
  sender: keys ? createWebPushSender(keys) : null,
  publicKey: keys?.publicKey ?? null,
});

/** For other modules (public booking): tell a barber about an event. */
export const notifyBarber: BarberNotifier = (...args) =>
  push.notifyBarber(...args);

export const createPushRouter = () =>
  ({
    /** The VAPID public key the browser subscribes with; null = push is off. */
    publicKey: professionalProcedure.query(() => push.publicKey()),
    subscribe: professionalProcedure
      .input(PushSubscribeSchema)
      .mutation(({ ctx, input }) =>
        push.subscribe(ctx.accountId, ctx.professionalId, input),
      ),
    unsubscribe: professionalProcedure
      .input(PushUnsubscribeSchema)
      .mutation(({ ctx, input }) =>
        push.unsubscribe(ctx.accountId, ctx.professionalId, input.endpoint),
      ),
  }) satisfies TRPCRouterRecord;
