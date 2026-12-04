import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { AgendaCopilot } from "../_components/agenda-copilot";

const ask = vi.hoisted(() => ({
  mutate: vi.fn(),
  data: {
    kind: "schedule",
    date: "2026-11-02",
    timezone: "America/Argentina/Buenos_Aires",
    bookings: [] as {
      startsAt: Date;
      endsAt: Date;
      kind: "appointment" | "block";
      serviceName: string | null;
    }[],
  },
  isError: false,
  isPending: false,
}));

vi.mock("@tanstack/react-query", () => ({ useMutation: () => ask }));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({ booking: { askSchedule: { mutationOptions: vi.fn() } } }),
}));

afterEach(() => {
  ask.data.bookings = [];
});

it("asks about the schedule and reports an empty day separately from an error", () => {
  render(<AgendaCopilot />);
  fireEvent.change(screen.getByLabelText("Consulta sobre la agenda"), {
    target: { value: "¿Cómo tengo la agenda mañana?" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Consultar" }));

  expect(ask.mutate).toHaveBeenCalledWith({
    prompt: "¿Cómo tengo la agenda mañana?",
  });
  expect(
    screen.getByText("No hay turnos ni bloqueos para esa fecha."),
  ).toBeTruthy();
});

it("labels named services, unnamed appointments and blocks", () => {
  const time = {
    startsAt: new Date("2026-11-02T13:00:00Z"),
    endsAt: new Date("2026-11-02T14:00:00Z"),
  };
  ask.data.bookings = [
    { ...time, kind: "appointment", serviceName: "Barba" },
    { ...time, kind: "appointment", serviceName: null },
    { ...time, kind: "appointment", serviceName: "  " },
    { ...time, kind: "block", serviceName: "Not a service label" },
  ];

  render(<AgendaCopilot />);

  const [named, unnamed, blank, block] = screen.getAllByRole("listitem");
  expect(named?.textContent).toContain("Barba");
  expect(unnamed?.textContent).toContain("Turno");
  expect(blank?.textContent).toContain("Turno");
  expect(block?.textContent).toContain("Bloqueo");
  expect(block?.textContent).not.toContain("Not a service label");
});
