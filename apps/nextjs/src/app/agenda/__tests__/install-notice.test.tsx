import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { InstallNoticeContainer } from "../_components/install/install-notice-container";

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

const KEY = "turno:install-notice";
const DAY = 24 * 60 * 60 * 1000;
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36";

const device = (userAgent: string, standalone = false) => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  vi.stubGlobal("matchMedia", () => ({ matches: standalone }));
};

const wrap = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <InstallNoticeContainer />
    </QueryClientProvider>,
  );

const title = "Instalá la app para recibir avisos";

beforeEach(() => {
  localStorage.clear();
  api.me.mockResolvedValue({ isDemo: false });
  device(IPHONE);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("install notice", () => {
  it("on an iPhone browser tab, explains that notices need the installed app", async () => {
    wrap();
    expect(await screen.findByRole("dialog", { name: title })).toBeVisible();
    expect(screen.getByText(/Compartir.*Agregar a inicio/)).toBeVisible();
  });

  it("remembers on this device when it was seen and does not show again for a week", async () => {
    const before = Date.now();
    wrap();
    fireEvent.click(await screen.findByRole("button", { name: "Entendido" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(Number(localStorage.getItem(KEY))).toBeGreaterThanOrEqual(before);
  });

  it("stays hidden when it was seen less than a week ago", async () => {
    localStorage.setItem(KEY, String(Date.now() - 6 * DAY));
    wrap();
    await waitFor(() => expect(api.me).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows again once a week has passed", async () => {
    localStorage.setItem(KEY, String(Date.now() - 8 * DAY));
    wrap();
    expect(await screen.findByRole("dialog", { name: title })).toBeVisible();
  });

  it("still shows when the saved value is not a date", async () => {
    localStorage.setItem(KEY, "garbage");
    wrap();
    expect(await screen.findByRole("dialog", { name: title })).toBeVisible();
  });

  it.each([
    ["on Android, where push works without installing", ANDROID, false],
    ["inside the installed iPhone app", IPHONE, true],
  ])("stays hidden %s", async (_, userAgent, standalone) => {
    device(userAgent, standalone);
    wrap();
    await waitFor(() => expect(api.me).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays hidden in the demo, where push is refused", async () => {
    api.me.mockResolvedValue({ isDemo: true });
    wrap();
    await waitFor(() => expect(api.me).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("stays hidden before the barber has an account", async () => {
    api.me.mockResolvedValue(null);
    wrap();
    await waitFor(() => expect(api.me).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
