import type { Ref } from "react";
import { ArrowUpIcon } from "lucide-react";

import { Button } from "@acme/ui/button";

/**
 * The field fixed at the bottom of the panel. It grows upward with the text
 * (capped, then scrolls). Enter sends, Shift+Enter adds a line. `busy` keeps
 * typing but not sending.
 */
export function CopilotForm(props: {
  fieldRef: Ref<HTMLTextAreaElement>;
  prompt: string;
  busy: boolean;
  onPromptChange: (prompt: string) => void;
  onAsk: (prompt: string) => void;
}) {
  const question = props.prompt.trim();
  const canSend = !props.busy && question !== "";

  return (
    <form
      className="space-y-2 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!canSend) return;
        props.onPromptChange("");
        props.onAsk(question);
      }}
    >
      <div className="flex items-end gap-2 rounded-3xl border bg-background p-1.5 pl-5 shadow-sm focus-within:ring-2 focus-within:ring-ring">
        {/* text-base: iOS zooms the page into any smaller field. */}
        {/* The invisible ::after copy of the text sets the grid's height, so the
            field grows with the text, no JS (field-sizing lacks Firefox support). */}
        <div
          data-value={props.prompt}
          className="grid min-w-0 flex-1 self-center text-base leading-6 after:invisible after:max-h-40 after:overflow-hidden after:whitespace-pre-wrap after:break-words after:py-2.5 after:content-[attr(data-value)_'_'] after:[grid-area:1/1] after:[scrollbar-gutter:stable]"
        >
          <textarea
            ref={props.fieldRef}
            aria-label="Consulta sobre la agenda"
            rows={1}
            className="max-h-40 resize-none overflow-y-auto whitespace-pre-wrap break-words bg-transparent py-2.5 outline-none [grid-area:1/1] [scrollbar-gutter:stable] placeholder:text-muted-foreground"
            placeholder="¿Qué necesitás?"
            autoComplete="off"
            enterKeyHint="send"
            maxLength={500}
            value={props.prompt}
            onChange={(event) => props.onPromptChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || event.shiftKey) return;
              // Enter that confirms an IME or autocomplete word is not a send.
              if (event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }}
          />
        </div>
        <Button
          type="submit"
          size="icon"
          aria-label="Consultar"
          className="size-11 shrink-0 rounded-full"
          disabled={!canSend}
        >
          <ArrowUpIcon aria-hidden />
        </Button>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        El asistente puede equivocarse. Revisá antes de confirmar.
      </p>
    </form>
  );
}
