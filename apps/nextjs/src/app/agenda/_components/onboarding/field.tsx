import type { ReactNode } from "react";

import { Label } from "@acme/ui/label";

/** Label, control, optional hint and error message of one form field. */
export function Field(props: {
  label: string;
  id: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={props.id}>{props.label}</Label>
      {props.children}
      {props.hint && (
        <p className="text-sm text-muted-foreground">{props.hint}</p>
      )}
      {props.error && (
        <p role="alert" className="text-sm text-destructive">
          {props.error}
        </p>
      )}
    </div>
  );
}
