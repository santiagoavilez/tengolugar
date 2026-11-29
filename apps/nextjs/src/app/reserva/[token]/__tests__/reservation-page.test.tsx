import { render, screen } from "@testing-library/react";
import { TRPCError } from "@trpc/server";
import { beforeEach, expect, it, vi } from "vitest";

import ReservationPage from "../page";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));
vi.mock("next/navigation", () => ({ notFound: api.notFound }));
vi.mock("@acme/api", () => ({
  createTRPCClerkContext: () => Promise.resolve({}),
  createCaller: () => ({ publicBooking: { get: api.get } }),
}));
vi.mock("../_components/reservation-container", () => ({
  ReservationContainer: ({
    initialData,
  }: {
    initialData?: { clientName: string };
  }) => <div>{initialData?.clientName}</div>,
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

it("hydrates a valid reservation and does not misclassify an upstream error as 404", async () => {
  api.get.mockResolvedValueOnce({ clientName: "Ana" });
  render(await run(token));
  expect(screen.getByText("Ana")).toBeVisible();
  api.get.mockRejectedValueOnce(
    new TRPCError({ code: "INTERNAL_SERVER_ERROR" }),
  );
  await expect(run(token)).rejects.toMatchObject({
    code: "INTERNAL_SERVER_ERROR",
  });
  expect(api.notFound).not.toHaveBeenCalled();
});
