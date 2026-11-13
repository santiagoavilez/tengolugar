import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ClientsContainer } from "../_components/clients/clients-container";

const api = vi.hoisted(() => ({
  me: vi.fn(),
  clients: vi.fn(),
  replace: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: api.replace }),
}));
vi.mock("../_components/attendance-summary", () => ({
  AttendanceSummary: (props: { timeZone: string }) => (
    <p>{`attendance ${props.timeZone}`}</p>
  ),
}));
vi.mock("../_components/reminder-summary", () => ({
  ReminderSummary: () => <p>reminders</p>,
}));
vi.mock("../_components/clients/waitlist-summary", () => ({
  WaitlistSummary: () => <p>waitlist</p>,
}));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    account: {
      me: { queryOptions: () => ({ queryKey: ["me"], queryFn: api.me }) },
    },
    booking: {
      clients: {
        queryOptions: () => ({ queryKey: ["clients"], queryFn: api.clients }),
      },
    },
  }),
}));

const BA = "America/Argentina/Buenos_Aires";

const wrap = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ClientsContainer />
    </QueryClientProvider>,
  );

describe("clients container", () => {
  beforeEach(() => vi.resetAllMocks());

  it("shows the no-shows card, the reminders and the clients, under the Clientes tab", async () => {
    api.me.mockResolvedValue({ account: { timezone: BA }, professional: {} });
    api.clients.mockResolvedValue({
      timezone: BA,
      clients: [
        {
          name: "Ana",
          key: "2995550000",
          phone: "2995550000",
          bookings: 2,
          lastStartsAt: new Date("2026-11-09T13:00:00Z"),
        },
      ],
    });
    wrap();

    expect(await screen.findByText("Ana")).toBeVisible();
    expect(screen.getByText(`attendance ${BA}`)).toBeVisible();
    expect(screen.getByText("reminders")).toBeVisible();
    expect(screen.getByText("waitlist")).toBeVisible();
    expect(
      screen.getByRole("heading", { name: "Clientes", level: 1 }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Clientes" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("sends a barber who has not onboarded to /agenda, without asking for clients", async () => {
    api.me.mockResolvedValue(null);
    wrap();
    await waitFor(() => expect(api.replace).toHaveBeenCalledWith("/agenda"));
    expect(api.clients).not.toHaveBeenCalled();
  });

  it("says so when the clients fail to load", async () => {
    api.me.mockResolvedValue({ account: { timezone: BA }, professional: {} });
    api.clients.mockRejectedValue(new Error("boom"));
    wrap();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "No pudimos cargar tus clientes",
    );
  });
});
