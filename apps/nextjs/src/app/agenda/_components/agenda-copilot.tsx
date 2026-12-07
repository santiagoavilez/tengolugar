"use client";

import { useState } from "react";

import { Button } from "@acme/ui/button";

import type { CopilotAnswerProps } from "./agenda-copilot-answer";
import { CopilotAnswer } from "./agenda-copilot-answer";

export function AgendaCopilot({
  onAsk,
  ...answer
}: CopilotAnswerProps & {
  onAsk: (prompt: string) => void;
}) {
  const [prompt, setPrompt] = useState("");
  const ready =
    !answer.pending && !answer.proposalActions.pending && prompt.trim() !== "";

  return (
    <section
      aria-label="Asistente de agenda"
      className="space-y-3 rounded-xl border p-3"
    >
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) onAsk(prompt.trim());
        }}
      >
        <label
          htmlFor="agenda-copilot-prompt"
          className="block text-sm font-medium"
        >
          Consulta sobre la agenda
        </label>
        <p id="agenda-copilot-hint" className="text-xs text-muted-foreground">
          Solo para pruebas locales. No ingreses datos personales.
        </p>
        <div className="flex gap-2">
          <input
            id="agenda-copilot-prompt"
            aria-describedby="agenda-copilot-hint"
            className="min-w-0 flex-1 rounded-md border bg-transparent px-2 text-sm"
            placeholder="¿Cómo tengo la agenda mañana?"
            maxLength={160}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            required
          />
          <Button type="submit" disabled={!ready}>
            Consultar
          </Button>
        </div>
      </form>
      <div aria-live="polite" className="space-y-1 text-sm">
        <CopilotAnswer {...answer} />
      </div>
    </section>
  );
}
