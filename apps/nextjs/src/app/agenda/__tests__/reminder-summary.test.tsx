import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { ReminderSummary } from "../_components/reminder-summary";

const { list, mark, info, failure } = vi.hoisted(() => ({
  list: vi.fn(),
  mark: vi.fn(),
  info: vi.fn(),
  failure: vi.fn(),
}));

vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({
    booking: {
      reminderList: {
        queryOptions: () => ({ queryKey: ["reminderList"], queryFn: list }),
        queryKey: () => ["reminderList"],
      },
      day: { queryKey: () => ["day"] },
      markReminderSent: {
        mutationOptions: (options: object) => ({
          ...options,
          mutationFn: (input: unknown) => mark(input),
        }),
      },
    },
  }),
}));
vi.mock("@acme/ui/toast", () => ({ toast: { info, error: failure } }));

const reminder = {
  id: "b1",
  startsAt: new Date(Date.now() + 60 * 60 * 1000),
  clientName: "Ana",
  clientPhone: "5492984123456",
  serviceName: "Corte",
  professionalName: "Juan",
};

const renderSummary = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ReminderSummary />
    </QueryClientProvider>,
  );

beforeEach(() => {
  list.mockResolvedValue({
    timezone: "America/Argentina/Buenos_Aires",
    reminders: [reminder],
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

it("reloads the list every minute, so a booking the hourly run reminded leaves it", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  renderSummary();
  await screen.findByText("Ana");
  expect(list).toHaveBeenCalledTimes(1);

  await act(() => vi.advanceTimersByTimeAsync(60_000));

  expect(list).toHaveBeenCalledTimes(2);
});

it("says so when an automatic reminder got there first", async () => {
  mark.mockResolvedValue({
    id: "b1",
    reminderSentAt: new Date(),
    reminderChannel: "whatsapp_api",
  });
  renderSummary();

  fireEvent.click(
    await screen.findByRole("link", { name: "Recordar por WhatsApp a Ana" }),
  );

  await vi.waitFor(() =>
    expect(info).toHaveBeenCalledWith(
      "Este turno ya tiene un recordatorio automático en curso.",
    ),
  );
});

it("stays quiet when the tap recorded the barber's own reminder", async () => {
  mark.mockResolvedValue({
    id: "b1",
    reminderSentAt: new Date(),
    reminderChannel: "whatsapp_manual",
  });
  renderSummary();

  fireEvent.click(
    await screen.findByRole("link", { name: "Recordar por WhatsApp a Ana" }),
  );

  await vi.waitFor(() => expect(mark).toHaveBeenCalledWith({ id: "b1" }));
  await vi.waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  expect(info).not.toHaveBeenCalled();
});
