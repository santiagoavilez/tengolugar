import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AgendaTopBar } from "../_components/push/agenda-top-bar";

const api = vi.hoisted(() => ({ me: vi.fn() }));

vi.mock("@clerk/nextjs", () => ({
  SignOutButton: (props: { children: React.ReactNode }) => props.children,
}));
vi.mock("~/lib/use-push-notifications", () => ({
  usePushNotifications: () => ({
    status: "off",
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
  beforeEach(() => vi.resetAllMocks());

  it("carries the push button for a barber with an account", async () => {
    api.me.mockResolvedValue({ account: {}, professional: {} });
    wrap();
    expect(
      await screen.findByRole("button", { name: "Activar avisos" }),
    ).toBeVisible();
    expect(screen.queryByRole("button", { name: "Cerrar sesión" })).toBeNull();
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
});
