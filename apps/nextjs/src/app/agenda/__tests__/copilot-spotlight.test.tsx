import { useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { AgendaCopilot } from "../_components/copilot/agenda-copilot";

const seenKey = "copilot-spotlight-seen";
const spotlightTitle = "¡Nuevo! Tu asistente";
const tomorrow = "¿Cómo tengo la agenda mañana?";

function Harness({ onAsk }: { onAsk: (prompt: string) => void }) {
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState("");
  return (
    <AgendaCopilot
      open={open}
      onOpenChange={setOpen}
      prompt={prompt}
      onPromptChange={setPrompt}
      exchanges={[]}
      onAsk={onAsk}
      onRestart={vi.fn()}
      proposalActions={{
        pending: false,
        onConfirm: vi.fn(),
        onCancel: vi.fn(),
        onEditLog: vi.fn(),
      }}
    />
  );
}

const spotlight = () => screen.queryByRole("dialog", { name: spotlightTitle });
const launcher = () => screen.getByRole("button", { name: "Abrir asistente" });

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("focuses Entendido on the first visit and saves dismissal", () => {
  render(<Harness onAsk={vi.fn()} />);

  expect(spotlight()).toBeInTheDocument();
  const understood = screen.getByRole("button", { name: "Entendido" });
  expect(understood).toHaveFocus();
  fireEvent.click(understood);

  expect(spotlight()).not.toBeInTheDocument();
  expect(launcher()).toHaveFocus();
  expect(window.localStorage.getItem(seenKey)).toBe("1");
});

it("skips the spotlight after it has been seen", () => {
  window.localStorage.setItem(seenKey, "1");
  render(<Harness onAsk={vi.fn()} />);

  expect(spotlight()).not.toBeInTheDocument();
});

it("pulses the launcher a few times after the agenda loads, never forever", () => {
  window.localStorage.setItem(seenKey, "1");
  render(<Harness onAsk={vi.fn()} />);

  // jsdom has no layout, so the Tailwind classes are the observable contract.
  const pulse = launcher().querySelector(".animate-ping");
  expect(pulse).toHaveClass(
    "[animation-delay:1s]",
    "[animation-iteration-count:4]",
    "motion-reduce:animate-none",
  );
});

it("saves dismissal when tapping the backdrop", () => {
  render(<Harness onAsk={vi.fn()} />);

  fireEvent.click(screen.getByLabelText("Cerrar aviso del asistente"));

  expect(spotlight()).not.toBeInTheDocument();
  expect(window.localStorage.getItem(seenKey)).toBe("1");
});

it("saves dismissal when pressing Escape", () => {
  render(<Harness onAsk={vi.fn()} />);

  fireEvent.keyDown(screen.getByRole("button", { name: "Entendido" }), {
    key: "Escape",
  });

  expect(spotlight()).not.toBeInTheDocument();
  expect(window.localStorage.getItem(seenKey)).toBe("1");
});

it("saves dismissal when opening the assistant from the spotlight", () => {
  render(<Harness onAsk={vi.fn()} />);

  fireEvent.click(launcher());

  expect(
    screen.getByRole("dialog", { name: "Asistente de agenda" }),
  ).toBeInTheDocument();
  expect(spotlight()).not.toBeInTheDocument();
  expect(window.localStorage.getItem(seenKey)).toBe("1");
});

it("opens the sheet and asks the agenda question from the pill", () => {
  window.localStorage.setItem(seenKey, "1");
  const onAsk = vi.fn();
  render(<Harness onAsk={onAsk} />);

  const pill = screen.getByRole("button", { name: tomorrow });
  fireEvent.click(pill);

  expect(pill).not.toBeInTheDocument();
  expect(
    screen.getByRole("dialog", { name: "Asistente de agenda" }),
  ).toBeInTheDocument();
  expect(onAsk).toHaveBeenCalledExactlyOnceWith(tomorrow);
});

it.each([
  { delay: 4000, label: "Agendar un cliente", prompt: "Agendame a " },
  { delay: 8000, label: "Registrar el día", prompt: "Hoy hice " },
])("opens the sheet with a draft for $label", ({ delay, label, prompt }) => {
  window.localStorage.setItem(seenKey, "1");
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  const onAsk = vi.fn();
  render(<Harness onAsk={onAsk} />);

  act(() => {
    vi.advanceTimersByTime(delay);
  });
  fireEvent.click(screen.getByRole("button", { name: label }));

  expect(screen.getByLabelText("Consulta sobre la agenda")).toHaveValue(prompt);
  expect(onAsk).not.toHaveBeenCalled();
});

it("keeps an existing draft when a prefill suggestion opens the sheet", () => {
  window.localStorage.setItem(seenKey, "1");
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  render(<Harness onAsk={vi.fn()} />);
  fireEvent.click(launcher());
  fireEvent.change(screen.getByLabelText("Consulta sobre la agenda"), {
    target: { value: "Mi borrador" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));

  act(() => {
    vi.advanceTimersByTime(4000);
  });
  fireEvent.click(screen.getByRole("button", { name: "Agendar un cliente" }));

  expect(screen.getByLabelText("Consulta sobre la agenda")).toHaveValue(
    "Mi borrador",
  );
});

it("keeps the first phrase without rotating under reduced motion", () => {
  window.localStorage.setItem(seenKey, "1");
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  render(<Harness onAsk={vi.fn()} />);

  act(() => {
    vi.advanceTimersByTime(4000);
  });

  expect(screen.getByRole("button", { name: tomorrow })).toBeInTheDocument();
});
