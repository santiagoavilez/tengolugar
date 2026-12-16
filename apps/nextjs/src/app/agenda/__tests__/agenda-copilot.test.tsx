import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import type { CopilotExchange } from "../_components/copilot/agenda-copilot-answer";
import { AgendaCopilot } from "../_components/copilot/agenda-copilot";

const timezone = "America/Argentina/Buenos_Aires";
const time = {
  startsAt: new Date("2026-11-02T13:00:00Z"),
  endsAt: new Date("2026-11-02T14:00:00Z"),
};

type Answer = CopilotExchange["answer"];

const schedule = (bookings: Record<string, unknown>[]): Answer =>
  ({ kind: "schedule", date: "2026-11-02", timezone, bookings }) as never;

type Props = Parameters<typeof AgendaCopilot>[0];

// The draft lives in the container; this holds it for the presentational tests.
function Harness(props: Omit<Props, "open" | "prompt" | "onPromptChange">) {
  const [prompt, setPrompt] = useState("");
  return (
    <AgendaCopilot {...props} open prompt={prompt} onPromptChange={setPrompt} />
  );
}

beforeEach(() => {
  window.localStorage.setItem("copilot-spotlight-seen", "1");
  // jsdom does not implement it.
  Element.prototype.scrollIntoView = vi.fn();
});

const renderCopilot = (exchanges: CopilotExchange[] = []) => {
  const onAsk = vi.fn();
  render(
    <Harness
      exchanges={exchanges}
      proposalActions={{
        pending: false,
        onConfirm: vi.fn(),
        onCancel: vi.fn(),
        onEditLog: vi.fn(),
      }}
      onOpenChange={vi.fn()}
      onAsk={onAsk}
      onRestart={vi.fn()}
    />,
  );
  return onAsk;
};
const renderAnswer = (answer: Answer) =>
  renderCopilot([{ question: "consulta", answer }]);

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

it("sends with Enter and keeps Shift+Enter for a new line", () => {
  const onAsk = renderCopilot();
  const field = screen.getByLabelText("Consulta sobre la agenda");
  expect(field.tagName).toBe("TEXTAREA");
  fireEvent.change(field, { target: { value: "Hoy hice dos cortes" } });

  fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
  expect(onAsk).not.toHaveBeenCalled();

  fireEvent.keyDown(field, { key: "Enter" });
  expect(onAsk).toHaveBeenCalledExactlyOnceWith("Hoy hice dos cortes");
});

it("does not send while the keyboard is still composing a word", () => {
  const onAsk = renderCopilot();
  const field = screen.getByLabelText("Consulta sobre la agenda");
  fireEvent.change(field, { target: { value: "Hoy hice" } });
  fireEvent.keyDown(field, { key: "Enter", isComposing: true });
  expect(onAsk).not.toHaveBeenCalled();
});

it("does not send a second question while one is pending", () => {
  const onAsk = renderAnswer(undefined);
  ask("otra consulta");
  expect(onAsk).not.toHaveBeenCalled();
  expect(screen.getByText("Consultando la agenda…")).toBeTruthy();
});

it("reports an error separately from an empty day", () => {
  renderAnswer({ kind: "failed" });
  expect(screen.getByText(/No se pudo consultar el asistente/)).toBeTruthy();
  expect(screen.queryByText(/No hay turnos/)).toBeNull();
});

it("asks for a single date when the request was ambiguous", () => {
  renderAnswer({ kind: "clarify" });
  expect(screen.getByText(/Indica una sola fecha/)).toBeTruthy();
});

it("shows a specific clarification from the server", () => {
  renderAnswer({
    kind: "clarify",
    question: "¿Cuál servicio? Tenés: Corte, Barba",
  });

  expect(
    screen.getByText("¿Cuál servicio? Tenés: Corte, Barba"),
  ).toBeInTheDocument();
  expect(screen.queryByText(/Indica una sola fecha/)).not.toBeInTheDocument();
});

it("names the day and reports it as empty", () => {
  renderAnswer(schedule([]));
  expect(screen.getByText("Lunes 2 de noviembre")).toBeInTheDocument();
  expect(
    screen.getByText("No hay turnos ni bloqueos para esa fecha."),
  ).toBeTruthy();
});

it("labels named services, unnamed appointments and blocks", () => {
  renderAnswer(
    schedule([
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
  );

  const [named, unnamed, blank, block] = screen.getAllByRole("listitem");
  expect(named).toHaveTextContent("17:00–17:45 Barba");
  expect(unnamed?.textContent).toContain("Turno");
  expect(blank?.textContent).toContain("Turno");
  expect(block?.textContent).toContain("Bloqueo");
  expect(block?.textContent).not.toContain("Not a service label");
});

it("warns about possible mistakes without the local-testing notice", () => {
  renderCopilot();
  expect(
    screen.getByRole("dialog", { name: "Asistente de agenda" }),
  ).not.toHaveAttribute("aria-describedby");
  expect(screen.queryByText(/pruebas locales/)).not.toBeInTheDocument();
  expect(
    screen.getByText(/El asistente puede equivocarse/),
  ).toBeInTheDocument();
});
