import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ProfileContainer } from "../_components/profile-container";

const api = vi.hoisted(() => ({ me: vi.fn(), replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: api.replace }),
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
      <ProfileContainer />
    </QueryClientProvider>,
  );

describe("profile container", () => {
  beforeEach(() => vi.resetAllMocks());

  it("shows the summary under Perfil when the account exists", async () => {
    api.me.mockResolvedValue({
      account: {
        name: "Juan",
        locationName: null,
        locationAddress: "Roca 123",
      },
      professional: {
        name: "Juan",
        slug: "juan",
        whatsapp: "5492984123456",
        photoPublicId: "dev/professionals/user_1/abc",
        bio: null,
      },
    });
    wrap();

    expect(
      await screen.findByText("turnobarberia.com/juan"),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Perfil" })).toBeInTheDocument();
    expect(screen.getByText("Atendés en tu domicilio")).toBeInTheDocument();
    expect(screen.getByAltText("Foto de Juan")).toBeInTheDocument();
    // Perfil lives under Ajustes: that tab is current, with a way back.
    expect(
      screen.getByRole("link", { name: "Ajustes", current: "page" }),
    ).toHaveAttribute("href", "/agenda/ajustes");
    expect(
      screen
        .getAllByRole("link", { name: /Ajustes/ })
        .map((l) => l.getAttribute("href")),
    ).toEqual(["/agenda/ajustes", "/agenda/ajustes"]);
  });

  it("sends a barber who has not onboarded to /agenda", async () => {
    api.me.mockResolvedValue(null);
    wrap();

    await waitFor(() => expect(api.replace).toHaveBeenCalledWith("/agenda"));
  });
});
