import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AgendaContainer } from "../_components/agenda-container";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  onboard: vi.fn(),
}));

vi.mock("~/env", () => ({ env: { NEXT_PUBLIC_APP_URL: undefined } }));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: {
        queryOptions: () => ({ queryKey: ["me"], queryFn: api.me }),
        queryKey: () => ["me"],
      },
      onboard: {
        mutationOptions: (o: object) => ({ mutationFn: api.onboard, ...o }),
      },
    },
  }),
}));

const wrap = (ui: ReactNode) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {ui}
    </QueryClientProvider>,
  );

describe("agenda container", () => {
  beforeEach(() => vi.resetAllMocks());

  it("shows the onboarding form when there is no account and the server conflict on submit", async () => {
    api.me.mockResolvedValue(null);
    api.onboard.mockRejectedValue(
      new Error("Ese link ya está en uso, elegí otro"),
    );
    wrap(<AgendaContainer />);

    fireEvent.change(await screen.findByLabelText(/nombre$/i), {
      target: { value: "Juan" },
    });
    fireEvent.change(screen.getByLabelText(/link público/i), {
      target: { value: "juan" },
    });
    fireEvent.click(screen.getByRole("button", { name: /crear mi cuenta/i }));

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Ese link ya está en uso, elegí otro",
      ),
    );
    expect(api.onboard).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Juan", slug: "juan" }),
      expect.anything(),
    );
  });

  it("shows the summary when the account exists", async () => {
    api.me.mockResolvedValue({
      account: {
        name: "Juan",
        timezone: "America/Argentina/Buenos_Aires",
        locationName: null,
        locationAddress: null,
      },
      professional: { name: "Juan", slug: "juan" },
    });
    wrap(<AgendaContainer />);

    expect(
      await screen.findByText("turnobarberia.com/juan"),
    ).toBeInTheDocument();
    expect(screen.getByText("Sin local cargado")).toBeInTheDocument();
  });
});
