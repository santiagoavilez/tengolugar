"use client";

import Link from "next/link";
import { BellIcon } from "@radix-ui/react-icons";
import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "~/trpc/react";

/** Polls while the tab is visible (react-query pauses intervals in the background). */
const UNREAD_POLL_MS = 30_000;

/** The way into the notification history, with the unread count on it. */
export function NotificationBell() {
  const trpc = useTRPC();
  const unread = useQuery({
    ...trpc.notification.unreadCount.queryOptions(),
    refetchInterval: UNREAD_POLL_MS,
  });
  const count = unread.data ?? 0;

  return (
    <Link
      href="/agenda/notificaciones"
      aria-label={
        count > 0 ? `Notificaciones, ${count} sin leer` : "Notificaciones"
      }
      className="relative inline-flex size-10 items-center justify-center rounded-full text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <BellIcon aria-hidden className="size-5" />
      {count > 0 && (
        <span
          aria-hidden
          className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-xs font-bold text-destructive-foreground"
        >
          {count > 99 ? "99+" : count}
        </span>
      )}
    </Link>
  );
}
