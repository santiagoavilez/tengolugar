import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { CopilotResult } from "../_components/copilot/agenda-copilot-answer";
import { AgendaCopilot } from "../_components/copilot/agenda-copilot";

const timezone = "America/Argentina/Buenos_Aires";
const time = {
  startsAt: new Date("2026-11-02T13:00:00Z"),
  endsAt: new Date("2026-11-02T14:00:00Z"),
};

const schedule = (bookings: Record<string, unknown>[]): CopilotResult =>
  ({ kind: "schedule", date: "2026-11-02", timezone, bookings }) as never;

type Props = Parameters<typeof AgendaCopilot>[0];

// The draft lives in the container; this holds it for the presentational tests.
function Harness(props: Omit<Props, "open" | "prompt" | "onPromptChange">) {
  const [prompt, setPrompt] = useState("");
  return (
    <AgendaCopilot {...props} open prompt={prompt} onPromptChange={setPrompt} />
  );
}

const renderCopilot = (props: Partial<Props> = {}) => {
  const onAsk = vi.fn();
  render(
    <Harness
      pending={false}
      failed={false}
      proposalActions={{
        pending: false,
        onConfirm: vi.fn(),
        onCancel: vi.fn(),
      }}
      onOpenChange={vi.fn()}
      onAsk={onAsk}
      onBackToStart={vi.fn()}
      {...props}
    />,
  );
  return onAsk;
};

const ask = (text: string) => {
  fireEvent.change(screen.getByLabelText("Consulta sobre la agenda"), {
    target: { value: text },
  });
  fireEvent.click(screen.getByRole("button", { name: "Consultar" }));
};

it("sends the trimmed question and ignores a blank one", () => {
  const onAsk = renderCopilot();
  expect(
    screen.getByRole("button", { name: "Consultar" }).hasAttribute("disabled"),
  ).toBe(true);

  ask("  ¿Cómo tengo la agenda mañana?  ");

  expect(onAsk).toHaveBeenCalledExactlyOnceWith(
    "¿Cómo tengo la agenda mañana?",
  );
});

it("does not send a second question while one is pending", () => {
  const onAsk = renderCopilot({ pending: true });
  ask("otra consulta");
  expect(onAsk).not.toHaveBeenCalled();
  expect(screen.getByText("Consultando la agenda…")).toBeTruthy();
});

it("reports an error separately from an empty day", () => {
  renderCopilot({ failed: true, result: schedule([]) });
  expect(screen.getByText(/No se pudo consultar el asistente/)).toBeTruthy();
  expect(screen.queryByText(/No hay turnos/)).toBeNull();
});

it("asks for a single date when the request was ambiguous", () => {
  renderCopilot({ result: { kind: "clarify" } });
  expect(screen.getByText(/Indica una sola fecha/)).toBeTruthy();
});

it("shows a specific clarification from the server", () => {
  renderCopilot({
    result: {
      kind: "clarify",
      question: "¿Cuál servicio? Tenés: Corte, Barba",
    },
  });

  expect(
    screen.getByText("¿Cuál servicio? Tenés: Corte, Barba"),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Indica una sola fecha/)).not.toBeInTheDocument();
});

it("names the day and reports it as empty", () => {
  renderCopilot({ result: schedule([]) });
  expect(screen.getByText("Lunes 2 de noviembre")).toBeInTheDocument();
  expect(
    screen.getByText("No hay turnos ni bloqueos para esa fecha."),
  ).toBeTruthy();
});

it("labels named services, unnamed appointments and blocks", () => {
  renderCopilot({
    result: schedule([
      {
        startsAt: new Date("2026-11-02T20:00:00Z"),
        endsAt: new Date("2026-11-02T20:45:00Z"),
        kind: "appointment",
        serviceName: "Barba",
      },
      { ...time, kind: "appointment", serviceName: null },
      { ...time, kind: "appointment", serviceName: "  " },
      { ...time, kind: "block", serviceName: "Not a service label" },
    ]),
  });

  const [named, unnamed, blank, block] = screen.getAllByRole("listitem");
  expect(named).toHaveTextContent("17:00–17:45 Barba");
  expect(unnamed?.textContent).toContain("Turno");
  expect(blank?.textContent).toContain("Turno");
  expect(block?.textContent).toContain("Bloqueo");
  expect(block?.textContent).not.toContain("Not a service label");
});

it("warns about local testing, personal data and possible mistakes", () => {
  renderCopilot();
  expect(
    screen.getByRole("dialog", { name: "Asistente de agenda" }),
  ).toHaveAccessibleDescription(
    "Solo para pruebas locales. No ingreses datos personales.",
  );
  expect(
    screen.getByText(/El asistente puede equivocarse/),
  ).toBeInTheDocument();
});
