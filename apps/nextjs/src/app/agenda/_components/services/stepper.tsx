import { MinusIcon, PlusIcon } from "lucide-react";

import { Button } from "@acme/ui/button";

/** A read-only value between minus and plus buttons; the caller decides the step and the limits. */
export function Stepper(props: {
  id: string;
  display: string;
  lessLabel: string;
  moreLabel: string;
  canLess: boolean;
  canMore: boolean;
  onLess: () => void;
  onMore: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11 shrink-0"
        aria-label={props.lessLabel}
        disabled={!props.canLess}
        onClick={props.onLess}
      >
        <MinusIcon />
      </Button>
      <output
        id={props.id}
        aria-live="polite"
        className="flex h-11 flex-1 items-center justify-center rounded-md border border-input text-base font-semibold tabular-nums"
      >
        {props.display}
      </output>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11 shrink-0"
        aria-label={props.moreLabel}
        disabled={!props.canMore}
        onClick={props.onMore}
      >
        <PlusIcon />
      </Button>
    </div>
  );
}
