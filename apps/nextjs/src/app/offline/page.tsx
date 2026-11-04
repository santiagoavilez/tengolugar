"use client";

import { Button } from "@acme/ui/button";

export default function OfflinePage() {
  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center gap-4 px-6 text-center">
      <h1 className="text-2xl font-bold">Sin conexión</h1>
      <p className="max-w-xs text-muted-foreground">
        Revisá tu conexión a internet y volvé a intentarlo.
      </p>
      <Button onClick={() => window.location.reload()}>Reintentar</Button>
    </main>
  );
}
