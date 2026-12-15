import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AccessBannerContainer } from "../_components/access/access-banner-container";

const api = vi.hoisted(() => ({ me: vi.fn() }));

vi.mock("~/env", () => ({ env: {} }));

vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: {
        queryOptions: () => ({ queryKey: ["account", "me"], queryFn: api.me }),
      },
    },
  }),
}));

const KEY = "turno:free-notice";
const DAY = 24 * 60 * 60 * 1000;
const FREE_TEXT = /estás en el plan Free/;

// Relative to the real clock: the container reads Date.now().
const account = (accessUntil: Date) => ({
  isDemo: false,
  account: { accessStatus: "trial", accessUntil },
});

const wrap = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AccessBannerContainer />
    </QueryClientProvider>,
  );

beforeEach(() => {
  localStorage.clear();
  api.me.mockResolvedValue(account(new Date(Date.now() - DAY)));
});

afterEach(() => vi.restoreAllMocks());

describe("access banner container", () => {
  it("closes the Free notice and keeps it hidden on this device for 7 days", async () => {
    const { unmount } = wrap();
    expect(await screen.findByText(FREE_TEXT)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Cerrar aviso" }));
    expect(screen.queryByText(FREE_TEXT)).not.toBeInTheDocument();
    unmount();

    // Reopened six days later: still hidden.
    localStorage.setItem(KEY, String(Date.now() - 6 * DAY));
    const again = wrap();
    await waitFor(() => expect(api.me).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByText(FREE_TEXT)).not.toBeInTheDocument();
    again.unmount();

    // A week later it comes back.
    localStorage.setItem(KEY, String(Date.now() - 7 * DAY));
    wrap();
    expect(await screen.findByText(FREE_TEXT)).toBeVisible();
  });

  it("never hides the last days of a trial, which have no close button", async () => {
    localStorage.setItem(KEY, String(Date.now()));
    api.me.mockResolvedValue(account(new Date(Date.now() + 2 * DAY)));
    wrap();

    expect(await screen.findByText(/^Tu prueba vence el/)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Cerrar aviso" }),
    ).not.toBeInTheDocument();
  });
});
