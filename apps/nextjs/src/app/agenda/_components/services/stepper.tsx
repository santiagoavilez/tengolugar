import { MinusIcon, PlusIcon } from "lucide-react";

import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";

/**
 * A number field between minus and plus buttons. The buttons are shortcuts;
 * any exact value can still be typed (the schema decides what is valid).
 * An empty field reports NaN, which the schema turns into its own message.
 */
export function Stepper(props: {
  id: string;
  value: number | undefined;
  placeholder?: string;
  invalid: boolean;
  lessLabel: string;
  moreLabel: string;
  canLess: boolean;
  canMore: boolean;
  onChange: (value: number) => void;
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
      <Input
        id={props.id}
        type="number"
        inputMode="numeric"
        placeholder={props.placeholder}
        aria-invalid={props.invalid}
        value={Number.isFinite(props.value) ? props.value : ""}
        onChange={(event) => props.onChange(event.target.valueAsNumber)}
        className="h-11 flex-1 text-center text-base font-semibold tabular-nums"
      />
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
