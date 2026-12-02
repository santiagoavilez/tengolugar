import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { PendingDepositsContainer } from "../_components/day/pending-deposits-container";

const api = vi.hoisted(() => ({
  list: vi.fn(),
  approve: vi.fn(),
  payAtVenue: vi.fn(),
  markAttendance: vi.fn(),
  reject: vi.fn(),
  resolveLate: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: {
        queryOptions: () => ({
          queryKey: ["me"],
          queryFn: () => Promise.resolve({ professional: { slug: "ana" } }),
        }),
      },
    },
    booking: {
      markAttendance: {
        mutationOptions: (opts: object) => ({
          ...opts,
          mutationFn: api.markAttendance,
        }),
      },
    },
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
      payAtVenue: {
        mutationOptions: (opts: object) => ({
          ...opts,
          mutationFn: api.payAtVenue,
        }),
      },
      rejectDeposit: {
        mutationOptions: (opts: object) => ({
          ...opts,
          mutationFn: api.reject,
        }),
      },
      resolveLateDeposit: {
        mutationOptions: (opts: object) => ({
          ...opts,
          mutationFn: api.resolveLate,
        }),
      },
    },
  }),
}));
vi.mock("@acme/ui/toast", () => ({ toast: { error: vi.fn() } }));
vi.mock("~/env", () => ({ env: {} }));
vi.mock("../_components/use-refresh-agenda", () => ({
  useRefreshAgenda: () => api.refresh,
}));

const receiptRevision = "a".repeat(32);
const deposit = {
  receiptRevision,
  lateReason: null,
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
  api.resolveLate.mockResolvedValue(undefined);
  api.refresh.mockResolvedValue(undefined);
});

// Decisions unlock once the receipt image is on screen (next/image reports it after decoding).
const openReceipt = async () => {
  fireEvent.load(
    await screen.findByRole("img", { name: "Comprobante de seña" }),
  );
  const reject = screen.getByRole("button", { name: "Rechazar comprobante" });
  await waitFor(() => expect(reject).toBeEnabled());
  return reject;
};

it("shows the late receipt for a taken slot and resolves it without approving", async () => {
  api.list
    .mockReset()
    .mockResolvedValueOnce([
      { ...deposit, clientPhone: "2984 123456", lateReason: "taken" },
    ])
    .mockResolvedValue([]);
  setup();
  const link = await screen.findByRole("link", {
    name: "Avisarle por WhatsApp",
  });
  expect(decodeURIComponent(link.getAttribute("href") ?? "")).toMatch(
    /^https:\/\/wa.me\/5492984123456\?text=Hola Ana, vi que transferiste la seña pero el turno del .+ ya estaba tomado\. ¿Te devuelvo la plata o te paso otro horario\?$/,
  );
  expect(
    screen.getByRole("link", { name: "Ver comprobante ampliado" }),
  ).toHaveAttribute(
    "href",
    `/api/deposit-proof/booking-id?revision=${receiptRevision}`,
  );
  expect(
    screen.queryByRole("button", { name: "Seña recibida" }),
  ).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Marcar como resuelto" }));
  await waitFor(() =>
    expect(api.resolveLate.mock.calls[0]?.[0]).toEqual({
      bookingId: "booking-id",
    }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole("button", { name: "Marcar como resuelto" }),
    ).not.toBeInTheDocument(),
  );
});

function setup() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <PendingDepositsContainer
        timeZone="America/Argentina/Buenos_Aires"
        now={deposit.startsAt}
      />
    </QueryClientProvider>,
  );
}

it("submits approval for the card booking and refreshes both the queue and agenda", async () => {
  setup();
  await openReceipt();
  fireEvent.click(screen.getByRole("button", { name: "Seña recibida" }));
  await waitFor(() =>
    expect(api.approve).toHaveBeenCalledWith(
      { bookingId: "booking-id", receiptRevision },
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
  fireEvent.click(await openReceipt());
  fireEvent.change(screen.getByRole("combobox"), {
    target: { value: "other" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Confirmar rechazo" }));
  await waitFor(() =>
    expect(api.reject).toHaveBeenCalledWith(
      { bookingId: "booking-id", receiptRevision, reason: "other" },
      expect.anything(),
    ),
  );
  await waitFor(() =>
    expect(screen.queryByText("Nueva seña")).not.toBeInTheDocument(),
  );
  expect(api.refresh).toHaveBeenCalledOnce();
  expect(api.list).toHaveBeenCalledTimes(2);
});

it.each(["2984 123456", "interno 7"])(
  "keeps the manual rejection contact after the pending card disappears (%s)",
  async (clientPhone) => {
    api.list
      .mockReset()
      .mockResolvedValueOnce([{ ...deposit, clientPhone }])
      .mockResolvedValue([]);
    setup();
    fireEvent.click(await openReceipt());
    fireEvent.change(screen.getByRole("combobox"), {
      target: { value: "not_received" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar rechazo" }));
    expect(await screen.findByText("Comprobante rechazado")).toBeVisible();
    expect(screen.queryByText("Nueva seña")).not.toBeInTheDocument();
    if (clientPhone === "interno 7") {
      expect(screen.getByText(clientPhone)).toBeVisible();
      expect(
        screen.queryByRole("link", { name: "Avisarle por WhatsApp" }),
      ).not.toBeInTheDocument();
    } else {
      const link = screen.getByRole("link", { name: "Avisarle por WhatsApp" });
      expect(decodeURIComponent(link.getAttribute("href") ?? "")).toMatch(
        /wa\.me\/5492984123456\?text=Hola Ana, no me llegó la seña del turno del .+, así que no pude reservarlo\. Si querés, sacá un turno nuevo desde https:\/\/tengolugar\.com\/ana\./,
      );
    }
  },
);

it("uses the existing attendance mutation for a started pending receipt", async () => {
  setup();
  fireEvent.click(await screen.findByRole("button", { name: "No vino" }));
  await waitFor(() =>
    expect(api.markAttendance.mock.calls[0]?.[0]).toEqual({
      id: "booking-id",
      status: "no_show",
    }),
  );
});

it("refreshes both views when the deposit was already resolved elsewhere, so the stale card goes away", async () => {
  api.approve.mockRejectedValue(
    new Error("Esta seña ya fue resuelta o venció."),
  );
  setup();
  await openReceipt();
  fireEvent.click(screen.getByRole("button", { name: "Seña recibida" }));
  await waitFor(() =>
    expect(screen.queryByText("Nueva seña")).not.toBeInTheDocument(),
  );
  expect(api.refresh).toHaveBeenCalledOnce();
  expect(api.list).toHaveBeenCalledTimes(2);
});
