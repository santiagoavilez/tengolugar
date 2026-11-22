import Link from "next/link";

import { Button } from "@acme/ui/button";

export default function BarberNotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-bold">No encontramos a este profesional</h1>
      <p className="text-muted-foreground">
        Revisá que el link esté completo o pedile uno nuevo por WhatsApp.
      </p>
      <Button asChild variant="outline">
        <Link href="/">Ir al inicio</Link>
      </Button>
    </main>
  );
}
