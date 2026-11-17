import type { TRPCRouterRecord } from "@trpc/server";

import { ListNotificationsSchema, MarkNotificationReadSchema } from "@acme/db";
import { db } from "@acme/db/client";

import type { NoticeRecorder } from "./notification.service";
import {
  anyAccessProfessionalProcedure,
  professionalProcedure,
} from "../../trpc";
import { createNotificationRepository } from "./notification.repository";
import { createNotificationService } from "./notification.service";

const notifications = createNotificationService({
  repository: createNotificationRepository(db),
});

/** For other modules (public booking): keep a notice in the barber's history. */
export const recordNotice: NoticeRecorder = (...args) =>
  notifications.record(...args);

// Every procedure acts on the signed-in barber: ids come from the context only.
export const createNotificationRouter = () =>
  ({
    list: professionalProcedure
      .input(ListNotificationsSchema)
      .query(({ ctx, input }) =>
        notifications.list(ctx.accountId, ctx.professionalId, input),
      ),
    unreadCount: professionalProcedure.query(({ ctx }) =>
      notifications.unreadCount(ctx.accountId, ctx.professionalId),
    ),
    markRead: anyAccessProfessionalProcedure
      .input(MarkNotificationReadSchema)
      .mutation(({ ctx, input }) =>
        notifications.markRead(ctx.accountId, ctx.professionalId, input.id),
      ),
    markAllRead: anyAccessProfessionalProcedure.mutation(({ ctx }) =>
      notifications.markAllRead(ctx.accountId, ctx.professionalId),
    ),
  }) satisfies TRPCRouterRecord;
