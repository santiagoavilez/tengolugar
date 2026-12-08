import type { Ref } from "react";
import { ArrowUpIcon } from "lucide-react";

import { Button } from "@acme/ui/button";

/** The field fixed at the bottom of the panel. `busy` keeps typing but not sending. */
export function CopilotForm(props: {
  fieldRef: Ref<HTMLInputElement>;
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
      <div className="flex items-center gap-2 rounded-full border bg-background p-1.5 pl-5 shadow-sm focus-within:ring-2 focus-within:ring-ring">
        {/* text-base: iOS zooms the page into any smaller field. */}
        <input
          ref={props.fieldRef}
          aria-label="Consulta sobre la agenda"
          className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          placeholder="¿Qué necesitás?"
          autoComplete="off"
          enterKeyHint="send"
          maxLength={160}
          value={props.prompt}
          onChange={(event) => props.onPromptChange(event.target.value)}
        />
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
