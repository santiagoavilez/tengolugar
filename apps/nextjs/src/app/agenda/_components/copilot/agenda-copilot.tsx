"use client";

import type { ComponentProps } from "react";
import { useRef } from "react";
import { SparklesIcon, SquarePenIcon } from "lucide-react";

import { cn } from "@acme/ui";
import { Sheet, SheetContent, SheetTitle } from "@acme/ui/sheet";

import type { CopilotSuggestion } from "./copilot-greeting";
import { CopilotConversation } from "./copilot-conversation";
import { CopilotForm } from "./copilot-form";
import { CopilotGreeting } from "./copilot-greeting";
import { CopilotPhrasePill } from "./copilot-phrase-pill";
import { CopilotSpotlight } from "./copilot-spotlight";
import { useCopilotSpotlight } from "./use-copilot-spotlight";

/** The floating star and the panel it opens: title, conversation, field. */
export function AgendaCopilot({
  open,
  onOpenChange,
  prompt,
  onPromptChange,
  exchanges,
  onAsk,
  onRestart,
  proposalActions,
}: ComponentProps<typeof CopilotConversation> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prompt: string;
  onPromptChange: (prompt: string) => void;
  onAsk: (prompt: string) => void;
  onRestart: () => void;
}) {
  const launcher = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const spotlight = useCopilotSpotlight();
  const spotlightActive = spotlight.visible && !open;
  const last = exchanges.at(-1);
  const answering = last !== undefined && !last.answer;
  const busy = answering || proposalActions.pending;
  const startWith = (opening: string) => {
    if (prompt.trim() === "") onPromptChange(opening);
    field.current?.focus();
  };
  const selectSuggestion = (suggestion: CopilotSuggestion) => {
    if ("opening" in suggestion) startWith(suggestion.opening);
    else onAsk(suggestion.label);
  };
  const openPanel = () => {
    if (spotlightActive) spotlight.dismiss();
    onOpenChange(true);
  };

  return (
    <>
      {/* Stacked above "Instalar app" (bottom 5rem, h-11), which shares the edge. */}
      <CopilotSpotlight
        active={spotlightActive}
        launcherRef={launcher}
        onDismiss={() => {
          spotlight.dismiss();
          launcher.current?.focus();
        }}
      >
        {!open && !spotlightActive && (
          <CopilotPhrasePill
            disabled={busy}
            onSelect={(suggestion) => {
              openPanel();
              selectSuggestion(suggestion);
            }}
          />
        )}
        <button
          ref={launcher}
          type="button"
          aria-label="Abrir asistente"
          aria-haspopup="dialog"
          onClick={openPanel}
          className={cn(
            "pointer-events-auto relative flex size-14 shrink-0 items-center justify-center bg-primary text-primary-foreground focus-visible:outline-none",
            spotlightActive
              ? "rounded-2xl shadow-[0_0_0_9999px_rgb(0_0_0/0.6)] ring-4 ring-yellow-400 focus-visible:ring-offset-2"
              : "rounded-full shadow-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          )}
        >
          {!open && !spotlightActive && (
            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 animate-ping rounded-full bg-primary [animation-delay:1s] [animation-iteration-count:4] motion-reduce:animate-none"
            />
          )}
          <SparklesIcon aria-hidden className="relative size-6" />
        </button>
      </CopilotSpotlight>

      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          className="h-[92dvh]"
          // No description: Radix needs it explicitly undefined to skip its warning.
          aria-describedby={undefined}
          // Focus the panel, not its first button: with a card open, that one
          // starts a new conversation and discards the card.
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
            {last && (
              <button
                type="button"
                aria-label="Nueva conversación"
                disabled={busy}
                onClick={onRestart}
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-secondary transition-colors hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <SquarePenIcon aria-hidden className="size-4" />
              </button>
            )}
            <div className="space-y-1">
              <SheetTitle>Asistente de agenda</SheetTitle>
            </div>
          </div>

          <div
            aria-live="polite"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4"
          >
            {last ? (
              <CopilotConversation
                exchanges={exchanges}
                proposalActions={proposalActions}
              />
            ) : (
              <CopilotGreeting onSelect={selectSuggestion} />
            )}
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
