import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { InstallButtonContainer } from "../_components/install/install-button-container";

const api = vi.hoisted(() => ({ me: vi.fn() }));

vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: {
        queryOptions: () => ({ queryKey: ["account", "me"], queryFn: api.me }),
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
      <InstallButtonContainer />
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("install button container", () => {
  it("offers to install once the barber has an account", async () => {
    api.me.mockResolvedValue({ isDemo: false });
    wrap();
    expect(
      await screen.findByRole("link", { name: "Instalar app" }),
    ).toBeVisible();
  });

  it("stays out of the onboarding, where it would cover the form", async () => {
    api.me.mockResolvedValue(null);
    wrap();
    await vi.waitFor(() => expect(api.me).toHaveBeenCalled());
    expect(screen.queryByText("Instalar app")).toBeNull();
  });
});
