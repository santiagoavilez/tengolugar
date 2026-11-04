import Link from "next/link";

import { Button } from "@acme/ui/button";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 text-center">
      <h1 className="text-4xl font-bold tracking-tight">Turnos</h1>
      <p className="max-w-md text-muted-foreground">
        Organizá la agenda de tu negocio y recibí reservas de tus clientes.
      </p>
      <Button asChild size="lg">
        <Link href="/sign-in">Ingresar</Link>
      </Button>
    </main>
  );
}
