import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SettingsContainer } from "../_components/settings/settings-container";

const api = vi.hoisted(() => ({ me: vi.fn(), replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: api.replace }),
}));
vi.mock("@clerk/nextjs", () => ({
  SignOutButton: (props: { children: React.ReactNode }) => props.children,
}));
vi.mock("~/env", () => ({
  env: {
    NEXT_PUBLIC_APP_URL: undefined,
    NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME: "demo",
  },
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
      <SettingsContainer />
    </QueryClientProvider>,
  );

describe("settings container", () => {
  beforeEach(() => vi.resetAllMocks());

  it("lists only the operating settings and a sign out", async () => {
    api.me.mockResolvedValue({
      account: {},
      professional: { name: "Juan", slug: "juan", photoPublicId: null },
    });
    wrap();
    expect(
      await screen.findByRole("link", { name: /Servicios/ }),
    ).toHaveAttribute("href", "/agenda/servicios");
    expect(
      screen.getByRole("link", { name: /Horarios y días libres/ }),
    ).toHaveAttribute("href", "/agenda/horarios");
    // The profile and the photos live under Mi página now.
    expect(
      screen.queryByRole("link", { name: /Perfil y link público/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /Fotos/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  });

  it("sends a barber who has not onboarded to /agenda", async () => {
    api.me.mockResolvedValue(null);
    wrap();
    await waitFor(() => expect(api.replace).toHaveBeenCalledWith("/agenda"));
  });

  it("says so when the account fails to load", async () => {
    api.me.mockRejectedValue(new Error("boom"));
    wrap();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar tu cuenta",
    );
  });
});
