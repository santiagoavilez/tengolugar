import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { NotificationsContainer } from "../_components/notifications/notifications-container";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  unread: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
  push: vi.fn(),
  enable: vi.fn(),
  disable: vi.fn(),
  pushState: { status: "on" },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: api.push }),
}));
vi.mock("~/lib/use-push-notifications", () => ({
  usePushNotifications: () => ({
    status: api.pushState.status,
    isWorking: false,
    error: undefined,
    enable: api.enable,
    disable: api.disable,
    retry: vi.fn(),
  }),
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    notification: {
      // Keys share the module prefix, as tRPC's do; pathFilter covers both.
      pathFilter: () => ({ queryKey: ["notification"] }),
      list: {
        infiniteQueryOptions: (
          input: { limit: number },
          opts: { getNextPageParam: (last: unknown) => unknown },
        ) => ({
          queryKey: ["notification", "list", "infinite"],
          queryFn: ({ pageParam }: { pageParam?: string }) =>
            api.list({ ...input, cursor: pageParam }),
          initialPageParam: undefined,
          ...opts,
        }),
      },
      unreadCount: {
        queryOptions: () => ({
          queryKey: ["notification", "unreadCount"],
          queryFn: api.unread,
        }),
      },
      markRead: {
        mutationOptions: (opts: object) => ({
          mutationFn: api.markRead,
          ...opts,
        }),
      },
      markAllRead: {
        mutationOptions: (opts: object) => ({
          mutationFn: api.markAllRead,
          ...opts,
        }),
      },
    },
  }),
}));

const wrap = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <NotificationsContainer />
    </QueryClientProvider>,
  );

const notice = (id: string, readAt: Date | null = null) => ({
  id,
  kind: "booking_created",
  title: `Nuevo turno ${id}`,
  body: "Juan · Corte · lun 9/11 10:00",
  url: `/agenda?fecha=2030-01-0${id.slice(-1)}`,
  readAt,
  createdAt: new Date("2030-01-01T12:00:00Z"),
});

describe("notifications container", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.pushState.status = "on";
    api.unread.mockResolvedValue(0);
    api.list.mockResolvedValue({ items: [], nextCursor: null });
  });

  it("invites to turn notices on with a banner while they are off", async () => {
    api.pushState.status = "off";
    wrap();

    expect(
      await screen.findByText("Activá los avisos para enterarte al instante"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Activar avisos" }));
    expect(api.enable).toHaveBeenCalled();
  });

  it("lets the barber turn notices off from here once they are on", async () => {
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: "Desactivar" }));
    expect(api.disable).toHaveBeenCalled();
    expect(
      screen.queryByText("Activá los avisos para enterarte al instante"),
    ).toBeNull();
  });

  it("explains why notices cannot be turned on on this device", async () => {
    api.pushState.status = "needs-install";
    wrap();

    expect(
      await screen.findByText(/primero agregá la app a tu pantalla de inicio/),
    ).toBeInTheDocument();
  });

  it("says so when there is nothing yet", async () => {
    wrap();

    expect(
      await screen.findByText("Todavía no tenés notificaciones."),
    ).toBeInTheDocument();
  });

  it("lists the notices, marking the unread ones", async () => {
    api.list.mockResolvedValue({
      items: [notice("n2"), notice("n1", new Date())],
      nextCursor: null,
    });
    wrap();

    const unread = await screen.findByRole("button", {
      name: /Nuevo turno n2/,
    });
    expect(unread).toHaveAccessibleName(/sin leer/);
    expect(
      screen.getByRole("button", { name: /Nuevo turno n1/ }),
    ).not.toHaveAccessibleName(/sin leer/);
  });

  it("tapping a notice marks it read and opens its day", async () => {
    api.list.mockResolvedValue({ items: [notice("n2")], nextCursor: null });
    api.markRead.mockResolvedValue(undefined);
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: /Nuevo turno n2/ }),
    );

    await waitFor(() =>
      expect(api.markRead.mock.calls[0]?.[0]).toEqual({ id: "n2" }),
    );
    expect(api.push).toHaveBeenCalledWith("/agenda?fecha=2030-01-02");
  });

  it("marks all as read and refreshes both the list and the count", async () => {
    api.unread.mockResolvedValueOnce(1).mockResolvedValue(0);
    api.list
      .mockResolvedValueOnce({ items: [notice("n2")], nextCursor: null })
      .mockResolvedValue({
        items: [notice("n2", new Date())],
        nextCursor: null,
      });
    api.markAllRead.mockResolvedValue(undefined);
    wrap();

    fireEvent.click(
      await screen.findByRole("button", { name: "Marcar todas como leídas" }),
    );

    await waitFor(() => expect(api.markAllRead).toHaveBeenCalled());
    // The list is refetched too, not only the count.
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Nuevo turno n2/ }),
      ).not.toHaveAccessibleName(/sin leer/),
    );
    expect(
      screen.queryByRole("button", { name: "Marcar todas como leídas" }),
    ).toBeNull();
  });

  it("hides mark all as read when everything is read", async () => {
    api.list.mockResolvedValue({ items: [notice("n2")], nextCursor: null });
    wrap();

    await screen.findByRole("button", { name: /Nuevo turno n2/ });
    expect(
      screen.queryByRole("button", { name: "Marcar todas como leídas" }),
    ).toBeNull();
  });

  it("loads the next page after the last notice shown", async () => {
    api.list
      .mockResolvedValueOnce({ items: [notice("n2")], nextCursor: "n2" })
      .mockResolvedValueOnce({ items: [notice("n1")], nextCursor: null });
    wrap();

    fireEvent.click(await screen.findByRole("button", { name: "Ver más" }));

    expect(
      await screen.findByRole("button", { name: /Nuevo turno n1/ }),
    ).toBeInTheDocument();
    expect(api.list).toHaveBeenLastCalledWith({ limit: 20, cursor: "n2" });
    expect(screen.queryByRole("button", { name: "Ver más" })).toBeNull();
  });
});
