import type { ReactNode } from "react";

export function PhoneFrame({ children }: { children: ReactNode }) {
  return (
    <div
      aria-hidden="true"
      className="mx-auto w-full min-w-0 max-w-72 rounded-[2.5rem] border-4 border-foreground/80 bg-background p-3 shadow-xl shadow-primary/10"
    >
      <div className="mx-auto mb-5 h-1.5 w-16 rounded-full bg-foreground/80" />
      {children}
      <div className="mx-auto mt-6 h-1 w-20 rounded-full bg-muted" />
    </div>
  );
}
