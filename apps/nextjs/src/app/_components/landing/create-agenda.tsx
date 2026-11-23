import Link from "next/link";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";

/** Sign-in with `prueba`: the page reads as starting the free trial. */
export const TRIAL_HREF = "/sign-in?prueba=1";

export function CreateAgenda(props: {
  variant?: "default" | "secondary";
  className?: string;
}) {
  return (
    <Button
      asChild
      size="lg"
      variant={props.variant}
      className={cn("h-12 w-full text-base sm:w-auto", props.className)}
    >
      <Link href={TRIAL_HREF}>Crear mi agenda gratis</Link>
    </Button>
  );
}
