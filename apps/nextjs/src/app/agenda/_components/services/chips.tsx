import { Button } from "@acme/ui/button";

/** One-tap common values; the chosen one is pressed. */
export function Chips(props: {
  label: string;
  values: readonly number[];
  selected: number | undefined;
  format: (value: number) => string;
  onPick: (value: number) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={props.label}>
      {props.values.map((value) => (
        <Button
          key={value}
          type="button"
          size="sm"
          variant={props.selected === value ? "default" : "outline"}
          aria-pressed={props.selected === value}
          onClick={() => props.onPick(value)}
        >
          {props.format(value)}
        </Button>
      ))}
    </div>
  );
}
