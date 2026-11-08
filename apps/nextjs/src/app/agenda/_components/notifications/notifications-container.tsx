"use client";

import { useRouter } from "next/navigation";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Skeleton } from "@acme/ui/skeleton";

import { usePushNotifications } from "~/lib/use-push-notifications";
import { useTRPC } from "~/trpc/react";
import { PushSettings } from "../push-settings";

const PAGE_SIZE = 20;

const when = new Intl.DateTimeFormat("es-AR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function NotificationsContainer() {
  const trpc = useTRPC();
  const router = useRouter();
  const queryClient = useQueryClient();

  const list = useInfiniteQuery(
    trpc.notification.list.infiniteQueryOptions(
      { limit: PAGE_SIZE },
      { getNextPageParam: (last) => last.nextCursor ?? undefined },
    ),
  );
  const unread = useQuery(trpc.notification.unreadCount.queryOptions());

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: trpc.notification.list.queryKey(),
      }),
      queryClient.invalidateQueries({
        queryKey: trpc.notification.unreadCount.queryKey(),
      }),
    ]);
  const markRead = useMutation(
    trpc.notification.markRead.mutationOptions({ onSettled: refresh }),
  );
  const markAllRead = useMutation(
    trpc.notification.markAllRead.mutationOptions({ onSettled: refresh }),
  );

  const items = list.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="space-y-6">
      <PushPanel />

      {(unread.data ?? 0) > 0 && (
        <Button
          type="button"
          variant="outline"
          className="w-full"
          disabled={markAllRead.isPending}
          onClick={() => markAllRead.mutate()}
        >
          Marcar todas como leídas
        </Button>
      )}

      {list.isError ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tus notificaciones. Probá de nuevo en un rato.
        </p>
      ) : list.isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : items.length === 0 ? (
        <div className="space-y-1 py-8 text-center">
          <p className="font-semibold">Todavía no tenés notificaciones.</p>
          <p className="text-sm text-muted-foreground">
            Cuando alguien reserve o cancele un turno, lo vas a ver acá.
          </p>
        </div>
      ) : (
        <ul className="divide-y border-y">
          {items.map((item) => {
            const isUnread = item.readAt === null;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-label={`${item.title}${isUnread ? ", sin leer" : ""}. ${item.body}`}
                  className="flex w-full items-start gap-3 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    if (isUnread) markRead.mutate({ id: item.id });
                    router.push(item.url);
                  }}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "mt-2 size-2 shrink-0 rounded-full",
                      isUnread ? "bg-primary" : "bg-transparent",
                    )}
                  />
                  <span className="min-w-0 flex-1 space-y-0.5">
                    <span
                      className={cn(
                        "block",
                        isUnread ? "font-bold" : "font-medium",
                      )}
                    >
                      {item.title}
                    </span>
                    <span className="block text-sm text-muted-foreground">
                      {item.body}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {when.format(item.createdAt)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {list.hasNextPage && (
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          {list.isFetchingNextPage ? "Cargando..." : "Ver más"}
        </Button>
      )}
    </div>
  );
}

/**
 * Push notices on this device: a banner inviting to turn them on, or the
 * controls that used to live behind the top bar's button (turning them off,
 * or why they cannot be turned on here).
 */
function PushPanel() {
  const push = usePushNotifications();

  if (push.status === "loading") return null;

  if (push.status === "off" && !push.error)
    return (
      <section className="space-y-3 rounded-2xl bg-primary/10 p-4">
        <p className="font-bold text-primary">
          Activá los avisos para enterarte al instante
        </p>
        <Button
          type="button"
          className="w-full"
          disabled={push.isWorking}
          onClick={() => void push.enable()}
        >
          {push.isWorking ? "Activando..." : "Activar avisos"}
        </Button>
      </section>
    );

  return (
    <section className="rounded-2xl border p-4">
      <PushSettings
        status={push.status}
        isWorking={push.isWorking}
        error={push.error}
        onEnable={() => void push.enable()}
        onDisable={() => void push.disable()}
        onRetry={push.retry}
      />
    </section>
  );
}
