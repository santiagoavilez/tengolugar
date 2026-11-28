"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignOutButton, useAuth, useSignIn } from "@clerk/nextjs";
import { useMutation } from "@tanstack/react-query";

import { Button } from "@acme/ui/button";

import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";

const CLERK_FAILED = "No pudimos abrir la demo. Probá de nuevo en un momento.";

/**
 * Opens the real panel as the demo barber: the server mints a one-time Clerk
 * sign-in token (`demo.startSession`) and Clerk signs in with it as a ticket.
 * An open session is never replaced: the visitor goes to their own agenda.
 */
export function DemoEntry() {
  const trpc = useTRPC();
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const { isLoaded, signIn, setActive } = useSignIn();
  const startSession = useMutation(trpc.demo.startSession.mutationOptions());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (isSignedIn)
    return (
      <div className="space-y-3">
        <p className="text-muted-foreground">
          Ya tenés una sesión iniciada. Para ver la demo, cerrá sesión primero.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="lg">
            <Link href="/agenda">Ir a tu agenda</Link>
          </Button>
          <SignOutButton redirectUrl="/probar">
            <Button variant="outline" size="lg">
              Cerrar sesión
            </Button>
          </SignOutButton>
        </div>
      </div>
    );

  const enter = async () => {
    if (!isLoaded) return;
    setError(null);
    setBusy(true);
    let ticket: string;
    try {
      ({ ticket } = await startSession.mutateAsync());
    } catch (e) {
      setError(errorMessage(e as Parameters<typeof errorMessage>[0]));
      setBusy(false);
      return;
    }
    try {
      const attempt = await signIn.create({ strategy: "ticket", ticket });
      if (attempt.status !== "complete") throw new Error(attempt.status ?? "");
      await setActive({ session: attempt.createdSessionId });
      router.push("/agenda");
    } catch {
      setError(CLERK_FAILED);
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <Button size="lg" className="w-full" disabled={busy} onClick={enter}>
        {busy ? "Abriendo la demo…" : "Entrar al panel"}
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
