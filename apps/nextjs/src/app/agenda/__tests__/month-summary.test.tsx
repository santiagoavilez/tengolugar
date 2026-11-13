import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { formatPrice } from "~/lib/service-format";
import { MonthSummary } from "../_components/month-summary";

const api = vi.hoisted(() => ({ incomeSummary: vi.fn() }));

vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    booking: {
      incomeSummary: {
        queryOptions: (input: { from: string; to: string }) => ({
          queryKey: ["booking", "incomeSummary", input],
          queryFn: () => api.incomeSummary(input),
        }),
      },
    },
  }),
}));

const wrap = (date: string) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MonthSummary date={date} />
    </QueryClientProvider>,
  );

describe("month summary", () => {
  beforeEach(() => vi.resetAllMocks());

  it("asks for the month of the shown date and titles it", async () => {
    api.incomeSummary.mockResolvedValue({
      clients: 40,
      expected: 400000,
      collected: 250000,
    });
    wrap("2026-11-13");

    const region = await screen.findByRole("region", {
      name: "Resumen del mes",
    });
    expect(api.incomeSummary).toHaveBeenCalledWith({
      from: "2026-11-01",
      to: "2026-12-01",
    });
    expect(region.textContent).toBe(
      `NoviembreClientes40Esperado${formatPrice(400000)}Cobrado${formatPrice(250000)}`,
    );
  });

  it("shows nothing for a month without appointments", async () => {
    api.incomeSummary.mockResolvedValue({
      clients: 0,
      expected: 0,
      collected: 0,
    });
    wrap("2026-12-31");

    await vi.waitFor(() => expect(api.incomeSummary).toHaveBeenCalled());
    expect(
      screen.queryByRole("region", { name: "Resumen del mes" }),
    ).toBeNull();
  });
});
