import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { CopilotExchange } from "../_components/copilot/agenda-copilot-answer";
import { AgendaCopilot } from "../_components/copilot/agenda-copilot";

const renders = vi.hoisted(() => ({ count: 0 }));
vi.mock("../_components/copilot/copilot-schedule", () => ({
  CopilotSchedule: () => {
    renders.count++;
    return <p>día</p>;
  },
}));

// Held outside, as container state is: the same objects on every render.
const exchanges: CopilotExchange[] = [
  { question: "agenda", answer: { kind: "schedule" } as never },
  { question: "otra", answer: { kind: "clarify" } },
];

function Harness() {
  const [prompt, setPrompt] = useState("");
  return (
    <AgendaCopilot
      open
      onOpenChange={vi.fn()}
      prompt={prompt}
      onPromptChange={setPrompt}
      exchanges={exchanges}
      onAsk={vi.fn()}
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

// The field lives in the same parent, so every keystroke re-renders the panel.
it("does not redraw earlier answers while typing", () => {
  Element.prototype.scrollIntoView = vi.fn();
  render(<Harness />);
  const before = renders.count;
  for (const value of ["a", "ab", "abc"])
    fireEvent.change(screen.getByLabelText("Consulta sobre la agenda"), {
      target: { value },
    });
  expect(renders.count - before).toBe(0);
});
