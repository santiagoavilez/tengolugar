import { render, screen } from "@testing-library/react";
import { TRPCError } from "@trpc/server";
import { beforeEach, expect, it, vi } from "vitest";

import ReservationPage from "../page";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  context: vi.fn(() => Promise.resolve({})),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("next/navigation", () => ({ notFound: api.notFound }));
vi.mock("@acme/api", () => ({
  createTRPCClerkContext: api.context,
  createCaller: () => ({ publicBooking: { get: api.get } }),
}));
vi.mock("../_components/reservation-container", () => ({
  ReservationContainer: ({
    initialData,
  }: {
    initialData?: { clientName: string };
  }) => <div>{initialData?.clientName ?? "Client loads reservation"}</div>,
}));

const run = (token: string) =>
  ReservationPage({
    params: Promise.resolve({ token }),
    searchParams: Promise.resolve({}),
  });
const token = "private-booking-token";
beforeEach(() => {
  api.get.mockReset();
  api.notFound.mockClear();
});

it("rejects malformed and unknown reservation tokens through Next.js notFound", async () => {
  await expect(run("bad")).rejects.toThrow("NEXT_NOT_FOUND");
  expect(api.get).not.toHaveBeenCalled();
  api.get.mockRejectedValue(new TRPCError({ code: "NOT_FOUND" }));
  await expect(run(token)).rejects.toThrow("NEXT_NOT_FOUND");
  expect(api.notFound).toHaveBeenCalledTimes(2);
});

it("hydrates a valid reservation", async () => {
  api.get.mockResolvedValueOnce({ clientName: "Ana" });
  render(await run(token));
  expect(screen.getByText("Ana")).toBeVisible();
});

it.each(["caller", "context"])(
  "falls back to client loading on a transient %s failure",
  async (source) => {
    const failure = new TRPCError({ code: "INTERNAL_SERVER_ERROR" });
    (source === "caller" ? api.get : api.context).mockRejectedValueOnce(
      failure,
    );
    render(await run(token));
    expect(screen.getByText("Client loads reservation")).toBeVisible();
    expect(api.notFound).not.toHaveBeenCalled();
  },
);
