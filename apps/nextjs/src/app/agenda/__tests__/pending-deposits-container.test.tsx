import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { PendingDepositsContainer } from "../_components/day/pending-deposits-container";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  approve: vi.fn(),
  reject: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    deposit: {
      pendingDeposits: {
        queryOptions: () => ({
          queryKey: ["pending-deposits"],
          queryFn: api.list,
        }),
        queryKey: () => ["pending-deposits"],
      },
      approveDeposit: {
        mutationOptions: (opts: object) => ({
          ...opts,
          mutationFn: api.approve,
        }),
      },
      rejectDeposit: {
        mutationOptions: (opts: object) => ({
          ...opts,
          mutationFn: api.reject,
        }),
      },
    },
  }),
}));
vi.mock("@acme/ui/toast", () => ({ toast: { error: vi.fn() } }));
vi.mock("../_components/use-refresh-agenda", () => ({
  useRefreshAgenda: () => api.refresh,
}));

const deposit = {
  bookingId: "booking-id",
  clientName: "Ana",
  clientPhone: null,
  service: "Corte",
  startsAt: new Date("2026-11-29T13:00:00Z"),
  uploadedAt: new Date("2026-11-28T13:00:00Z"),
  amount: 2000,
};

beforeEach(() => {
  vi.resetAllMocks();
  api.list.mockResolvedValueOnce([deposit]).mockResolvedValue([]);
  api.approve.mockResolvedValue(undefined);
  api.reject.mockResolvedValue(undefined);
  api.refresh.mockResolvedValue(undefined);
});

function setup() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <PendingDepositsContainer timeZone="America/Argentina/Buenos_Aires" />
    </QueryClientProvider>,
  );
}

it("submits approval for the card booking and refreshes both the queue and agenda", async () => {
  setup();
  fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));
  await waitFor(() =>
    expect(api.approve).toHaveBeenCalledWith(
      { bookingId: "booking-id" },
      expect.anything(),
    ),
  );
  await waitFor(() =>
    expect(screen.queryByText("Nueva seña")).not.toBeInTheDocument(),
  );
  expect(api.refresh).toHaveBeenCalledOnce();
  expect(api.list).toHaveBeenCalledTimes(2);
});

it("submits the selected rejection reason for the card booking and refreshes both views", async () => {
  setup();
  fireEvent.click(await screen.findByRole("button", { name: "Rechazar" }));
  fireEvent.change(screen.getByRole("combobox"), {
    target: { value: "other" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar rechazo" }));
  await waitFor(() =>
    expect(api.reject).toHaveBeenCalledWith(
      { bookingId: "booking-id", reason: "other" },
      expect.anything(),
    ),
  );
  await waitFor(() =>
    expect(screen.queryByText("Nueva seña")).not.toBeInTheDocument(),
  );
  expect(api.refresh).toHaveBeenCalledOnce();
  expect(api.list).toHaveBeenCalledTimes(2);
});

it("refreshes both views when the deposit was already resolved elsewhere, so the stale card goes away", async () => {
  api.approve.mockRejectedValue(
    new Error("Esta seña ya fue resuelta o venció."),
  );
  setup();
  fireEvent.click(await screen.findByRole("button", { name: "Aprobar" }));
  await waitFor(() =>
    expect(screen.queryByText("Nueva seña")).not.toBeInTheDocument(),
  );
  expect(api.refresh).toHaveBeenCalledOnce();
  expect(api.list).toHaveBeenCalledTimes(2);
});
