import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CancellationWindowContainer } from "../_components/schedule/cancellation-window";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  updateSettings: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@acme/ui/toast", () => ({ toast: api.toast }));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: {
        queryOptions: () => ({ queryKey: ["account", "me"], queryFn: api.me }),
        queryKey: () => ["account", "me"],
      },
      updateSettings: {
        mutationOptions: (o: object) => ({
          mutationFn: api.updateSettings,
          ...o,
        }),
      },
    },
  }),
}));

const me = (hours: number) => ({
  account: { cancellationWindowHours: hours },
  professional: { name: "Manuel" },
  isDemo: false,
});

const wrap = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <CancellationWindowContainer />
    </QueryClientProvider>,
  );

describe("cancellation window setting", () => {
  beforeEach(() => vi.resetAllMocks());

  it("shows the stored window", async () => {
    api.me.mockResolvedValue(me(24));
    wrap();

    expect(
      await screen.findByLabelText("Plazo para cancelar o reprogramar"),
    ).toHaveValue("24");
  });

  it("saves a new window and shows what it means for the client", async () => {
    api.me.mockResolvedValueOnce(me(0)).mockResolvedValue(me(12));
    api.updateSettings.mockResolvedValue({});
    wrap();

    const select = await screen.findByLabelText(
      "Plazo para cancelar o reprogramar",
    );
    expect(select).toHaveValue("0");
    fireEvent.change(select, { target: { value: "12" } });

    await waitFor(() =>
      expect(api.updateSettings.mock.calls[0]?.[0]).toEqual({
        cancellationWindowHours: 12,
      }),
    );
    expect(api.toast.success).toHaveBeenCalledWith("Plazo guardado");
    expect(
      await screen.findByText(
        "Tus clientes pueden cancelar o reprogramar desde su link hasta 12 h antes del turno.",
      ),
    ).toBeVisible();
  });

  it("explains that without a window clients can change until the start", async () => {
    api.me.mockResolvedValue(me(0));
    wrap();

    expect(
      await screen.findByText(
        "Tus clientes pueden cancelar o reprogramar desde su link hasta que empieza el turno.",
      ),
    ).toBeVisible();
  });

  it("shows the server's message when saving fails", async () => {
    api.me.mockResolvedValue(me(0));
    api.updateSettings.mockRejectedValue(
      Object.assign(new Error("La demo no se puede modificar"), {
        data: { code: "FORBIDDEN" },
      }),
    );
    wrap();

    fireEvent.change(
      await screen.findByLabelText("Plazo para cancelar o reprogramar"),
      { target: { value: "24" } },
    );

    await waitFor(() =>
      expect(api.toast.error).toHaveBeenCalledWith(
        "La demo no se puede modificar",
      ),
    );
  });
});
