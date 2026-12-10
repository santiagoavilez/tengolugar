import Link from "next/link";

import { Button } from "@acme/ui/button";

// The page calls notFound() for a malformed or unknown token: without this the
// client would get Next's generic English 404.
export default function ReservationNotFound() {
  return (
    <main className="mx-auto flex min-h-[60vh] w-full max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-bold">No encontramos este turno</h1>
      <p className="text-muted-foreground">Revisá que el link esté completo.</p>
      <Button asChild variant="outline">
        <Link href="/">Ir al inicio</Link>
      </Button>
    </main>
  );
}
