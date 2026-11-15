import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import SharePage from "../compartir/page";

const api = vi.hoisted(() => ({ me: vi.fn(), replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: api.replace }),
}));
vi.mock("~/env", () => ({
  env: { NEXT_PUBLIC_APP_URL: "https://turnos.example:8443" },
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: {
        queryOptions: () => ({
          queryKey: ["account", "me"],
          queryFn: api.me,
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
      <SharePage />
    </QueryClientProvider>,
  );

describe("share page", () => {
  beforeEach(() => vi.resetAllMocks());

  it("previews the poster and offers it as a download", async () => {
    api.me.mockResolvedValue({
      professional: { name: "Juan", slug: "juan-perez" },
    });
    wrap();

    expect(
      await screen.findByRole("img", {
        name: "Póster con el código QR de tu link",
      }),
    ).toHaveAttribute("src", "/agenda/compartir/poster");
    const download = screen.getByRole("link", { name: "Descargar póster" });
    expect(download).toHaveAttribute("href", "/agenda/compartir/poster");
    expect(download).toHaveAttribute("download", "poster-juan-perez.png");
    expect(screen.getByRole("heading", { name: "Compartir" })).toBeVisible();

    expect(
      screen.getByRole("img", { name: "Imagen para estados con tu link" }),
    ).toHaveAttribute("src", "/agenda/compartir/estado");
    const status = screen.getByRole("link", { name: "Descargar imagen" });
    expect(status).toHaveAttribute("href", "/agenda/compartir/estado");
    expect(status).toHaveAttribute("download", "estado-juan-perez.png");
  });

  it("sends a user who has not onboarded back to the agenda", async () => {
    api.me.mockResolvedValue(null);
    wrap();

    await waitFor(() => expect(api.replace).toHaveBeenCalledWith("/agenda"));
    expect(screen.queryByRole("link", { name: "Descargar póster" })).toBeNull();
  });
});
