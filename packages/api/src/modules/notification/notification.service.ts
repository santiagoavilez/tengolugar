import type { z } from "zod";

import type { ListNotificationsSchema, Notification } from "@acme/db";

import type { NotificationRepository } from "./notification.repository";

/** What other modules (public booking) need: keep one notice in a barber's history. */
export type NoticeRecorder = (
  accountId: string,
  professionalId: string,
  notice: Pick<
    typeof Notification.$inferInsert,
    "kind" | "title" | "body" | "url"
  >,
) => Promise<void>;

export interface NotificationServiceDeps {
  repository: Pick<
    NotificationRepository,
    "insert" | "listPage" | "countUnread" | "markRead" | "markAllRead"
  >;
  now?: () => Date;
}

export const createNotificationService = ({
  repository,
  now = () => new Date(),
}: NotificationServiceDeps) => {
  const record: NoticeRecorder = (accountId, professionalId, notice) =>
    repository.insert({ accountId, professionalId, ...notice });

  /** One extra row tells whether a next page exists, without a count query. */
  const list = async (
    accountId: string,
    professionalId: string,
    input: z.infer<typeof ListNotificationsSchema>,
  ) => {
    const rows = await repository.listPage(
      accountId,
      professionalId,
      input.cursor,
      input.limit + 1,
    );
    const items = rows.slice(0, input.limit);
    const nextCursor =
      rows.length > input.limit ? (items.at(-1)?.id ?? null) : null;
    return { items, nextCursor };
  };

  const unreadCount = (accountId: string, professionalId: string) =>
    repository.countUnread(accountId, professionalId);

  const markRead = (accountId: string, professionalId: string, id: string) =>
    repository.markRead(accountId, professionalId, id, now());

  const markAllRead = (accountId: string, professionalId: string) =>
    repository.markAllRead(accountId, professionalId, now());

  return { record, list, unreadCount, markRead, markAllRead };
};
export type NotificationService = ReturnType<typeof createNotificationService>;
