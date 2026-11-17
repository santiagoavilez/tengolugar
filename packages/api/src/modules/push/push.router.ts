import type { TRPCRouterRecord } from "@trpc/server";

import { PushSubscribeSchema, PushUnsubscribeSchema } from "@acme/db";
import { db } from "@acme/db/client";

import type { BarberNotifier } from "./push.service";
import { vapidKeysFromEnv } from "../../lib/vapid-config";
import { createWebPushSender } from "../../lib/web-push-sender";
import {
  anyAccessProfessionalProcedure,
  nonDemoProfessionalProcedure,
  professionalProcedure,
} from "../../trpc";
import { createPushRepository } from "./push.repository";
import { createPushService } from "./push.service";

// All three or nothing: without keys push is off (no hardcoded fallback key).
const keys = vapidKeysFromEnv({
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
  VAPID_SUBJECT: process.env.VAPID_SUBJECT,
});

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
    subscribe: nonDemoProfessionalProcedure
      .input(PushSubscribeSchema)
      .mutation(({ ctx, input }) =>
        push.subscribe(ctx.accountId, ctx.professionalId, input),
      ),
    unsubscribe: anyAccessProfessionalProcedure
      .input(PushUnsubscribeSchema)
      .mutation(({ ctx, input }) =>
        push.unsubscribe(ctx.accountId, ctx.professionalId, input.endpoint),
      ),
  }) satisfies TRPCRouterRecord;
