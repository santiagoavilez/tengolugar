import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AgendaTopBar } from "../_components/push/agenda-top-bar";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  unread: vi.fn(),
  push: { status: "off" },
}));

vi.mock("@clerk/nextjs", () => ({
  SignOutButton: (props: { children: React.ReactNode }) => props.children,
}));
vi.mock("~/lib/use-push-notifications", () => ({
  usePushNotifications: () => ({
    status: api.push.status,
    isWorking: false,
    error: undefined,
    enable: vi.fn(),
    disable: vi.fn(),
    retry: vi.fn(),
  }),
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: { queryOptions: () => ({ queryKey: ["me"], queryFn: api.me }) },
    },
    notification: {
      unreadCount: {
        queryOptions: () => ({ queryKey: ["unread"], queryFn: api.unread }),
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
      <AgendaTopBar />
    </QueryClientProvider>,
  );

describe("agenda top bar", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    api.push.status = "off";
    api.unread.mockResolvedValue(0);
  });

  it("carries the push button and the bell while notices are off", async () => {
    api.me.mockResolvedValue({ account: {}, professional: {} });
    wrap();
    expect(
      await screen.findByRole("button", { name: "Activar avisos" }),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Notificaciones" }),
    ).toHaveAttribute("href", "/agenda/notificaciones");
    expect(screen.queryByRole("button", { name: "Cerrar sesión" })).toBeNull();
  });

  it("swaps the push button for the bell with the unread count once notices are on", async () => {
    api.push.status = "on";
    api.unread.mockResolvedValue(3);
    api.me.mockResolvedValue({ account: {}, professional: {} });
    wrap();

    const bell = await screen.findByRole("link", {
      name: "Notificaciones, 3 sin leer",
    });
    expect(bell).toHaveTextContent("3");
    expect(screen.queryByRole("button", { name: /avisos/i })).toBeNull();
  });

  it("caps the count at 99+", async () => {
    api.push.status = "on";
    api.unread.mockResolvedValue(140);
    api.me.mockResolvedValue({ account: {}, professional: {} });
    wrap();

    expect(
      await screen.findByRole("link", { name: "Notificaciones, 140 sin leer" }),
    ).toHaveTextContent("99+");
  });

  it("offers to sign out before onboarding", async () => {
    api.me.mockResolvedValue(null);
    wrap();
    expect(
      await screen.findByRole("button", { name: "Cerrar sesión" }),
    ).toBeVisible();
  });

  it("keeps sign out reachable when the account fails to load", async () => {
    api.me.mockRejectedValue(new Error("boom"));
    wrap();
    expect(
      await screen.findByRole("button", { name: "Cerrar sesión" }),
    ).toBeVisible();
  });

  it("tells the demo visitor where they are and how to leave, instead of push", async () => {
    api.me.mockResolvedValue({ account: {}, professional: {}, isDemo: true });
    wrap();

    expect(
      await screen.findByText(/Estás en el panel de demostración/),
    ).toBeVisible();
    expect(
      screen.getByRole("link", { name: "Ver su página de reservas" }),
    ).toHaveAttribute("href", "/demo");
    expect(
      screen.getByRole("button", { name: "Crear mi agenda" }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Activar avisos" })).toBeNull();
  });
});
