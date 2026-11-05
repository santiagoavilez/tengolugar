import type { ComponentType } from "react";
import { CheckIcon } from "@radix-ui/react-icons";

import { cn } from "@acme/ui";

export interface ProgressStep {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

/**
 * A thin progress bar plus one icon per step. Items are not clickable: jumping
 * forward would bypass the per-step validation.
 */
export function StepProgress(props: {
  steps: readonly ProgressStep[];
  /** Zero-based index of the current step. */
  index: number;
}) {
  const total = props.steps.length;
  const current = props.index + 1;

  return (
    <div className="space-y-4">
      <div
        role="progressbar"
        aria-label="Progreso"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={current}
        className="h-1.5 rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-all motion-reduce:transition-none"
          style={{ width: `${(current / total) * 100}%` }}
        />
      </div>
      <ol className="flex justify-between">
        {props.steps.map((step, i) => {
          const state =
            i < props.index
              ? "done"
              : i === props.index
                ? "active"
                : "upcoming";
          const Icon = state === "done" ? CheckIcon : step.icon;
          return (
            <li
              key={step.id}
              data-state={state}
              aria-current={state === "active" ? "step" : undefined}
              className="flex flex-1 flex-col items-center gap-1.5"
            >
              <span
                className={cn(
                  "flex size-8 items-center justify-center rounded-full border transition-colors",
                  state === "active" &&
                    "border-primary bg-primary text-primary-foreground",
                  state === "done" &&
                    "border-primary/40 bg-primary/10 text-primary",
                  state === "upcoming" && "bg-background text-muted-foreground",
                )}
              >
                <Icon aria-hidden className="size-4" />
              </span>
              <span
                className={cn(
                  "text-xs font-medium",
                  state === "active"
                    ? "text-foreground"
                    : "text-muted-foreground",
                )}
              >
                {step.label}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
