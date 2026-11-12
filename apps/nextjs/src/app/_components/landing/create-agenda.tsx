import Link from "next/link";

import { Button } from "@acme/ui/button";

export function CreateAgenda() {
  return (
    <Button asChild size="lg" className="w-full sm:w-auto">
      <Link href="/sign-in">Crear mi agenda</Link>
    </Button>
  );
}
