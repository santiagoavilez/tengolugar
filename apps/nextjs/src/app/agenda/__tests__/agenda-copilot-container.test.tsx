import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { AgendaCopilotContainer } from "../_components/agenda-copilot-container";

const mutation = vi.hoisted(() => ({
  mutate: vi.fn(),
  isPending: false,
  isError: true,
  data: undefined,
}));

vi.mock("@tanstack/react-query", () => ({ useMutation: () => mutation }));
vi.mock("~/trpc/react", () => ({
  useTRPC: () => ({ booking: { askSchedule: { mutationOptions: vi.fn() } } }),
}));

it("wires the askSchedule mutation into the presentational copilot", () => {
  render(<AgendaCopilotContainer />);

  fireEvent.change(screen.getByLabelText("Consulta sobre la agenda"), {
    target: { value: "agenda mañana" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Consultar" }));

  expect(mutation.mutate).toHaveBeenCalledExactlyOnceWith({
    prompt: "agenda mañana",
  });
  expect(screen.getByText(/No se pudo consultar el asistente/)).toBeTruthy();
});
