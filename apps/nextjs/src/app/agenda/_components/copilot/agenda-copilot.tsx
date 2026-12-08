"use client";

import { useRef } from "react";
import { ArrowLeftIcon, SparklesIcon } from "lucide-react";

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@acme/ui/sheet";

import type { CopilotAnswerProps } from "./agenda-copilot-answer";
import { CopilotAnswer } from "./agenda-copilot-answer";
import { CopilotForm } from "./copilot-form";
import { CopilotGreeting } from "./copilot-greeting";

/** The floating star and the panel it opens: title, last exchange, field. */
export function AgendaCopilot({
  open,
  onOpenChange,
  prompt,
  onPromptChange,
  question,
  onAsk,
  onBackToStart,
  ...answer
}: CopilotAnswerProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prompt: string;
  onPromptChange: (prompt: string) => void;
  /** The last question sent; without one the panel greets. */
  question?: string;
  onAsk: (prompt: string) => void;
  onBackToStart: () => void;
}) {
  const launcher = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const busy = answer.pending || answer.proposalActions.pending;
  const startBooking = () => {
    if (prompt.trim() === "") onPromptChange("Agendame a ");
    field.current?.focus();
  };

  return (
    <>
      {/* Stacked above "Instalar app" (bottom 5rem, h-11), which shares the edge. */}
      <button
        ref={launcher}
        type="button"
        aria-label="Abrir asistente"
        aria-haspopup="dialog"
        onClick={() => onOpenChange(true)}
        className="fixed bottom-[calc(8.5rem+env(safe-area-inset-bottom))] right-4 z-30 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <SparklesIcon aria-hidden className="size-6" />
      </button>

      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          className="h-[92dvh]"
          // Focus the panel, not its first button: with a card open, that one
          // goes back to the start and discards the card.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            launcher.current?.focus();
          }}
        >
          <div className="flex items-start gap-3 px-5 pb-3 pr-16 pt-3">
            {question && (
              <button
                type="button"
                aria-label="Volver al inicio"
                disabled={busy}
                onClick={onBackToStart}
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary transition-colors hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <ArrowLeftIcon aria-hidden className="size-4" />
              </button>
            )}
            <div className="space-y-1">
              <SheetTitle>Asistente de agenda</SheetTitle>
              <SheetDescription>
                Solo para pruebas locales. No ingreses datos personales.
              </SheetDescription>
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
            {question ? (
              <p className="break-words font-semibold">{question}</p>
            ) : (
              <CopilotGreeting onAsk={onAsk} onStartBooking={startBooking} />
            )}
            <div aria-live="polite" className="space-y-3 leading-relaxed">
              <CopilotAnswer {...answer} />
            </div>
          </div>

          <CopilotForm
            fieldRef={field}
            prompt={prompt}
            busy={busy}
            onPromptChange={onPromptChange}
            onAsk={onAsk}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
