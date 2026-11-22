import type { Metadata } from "next";
import Link from "next/link";

import { SITE } from "~/lib/site";
import { DemoEntry } from "./_components/demo-entry";

export const metadata: Metadata = {
  title: `Probá el panel · ${SITE.name}`,
  description:
    "Entrá al panel de un profesional de demostración, sin registrarte.",
};

export default function DemoPage() {
  return (
    <main className="mx-auto flex min-h-[80dvh] max-w-md flex-col justify-center gap-6 px-4 py-10">
      <div className="space-y-2">
        <p className="text-sm font-semibold text-primary">Demostración</p>
        <h1 className="text-3xl font-extrabold tracking-tight">
          Probá el panel del profesional
        </h1>
        <p className="text-muted-foreground">
          Entrás a la agenda de Vicky, una profesional de mentira, sin
          registrarte. Tocá lo que quieras: los datos se reinician todas las
          noches. Si reservás en{" "}
          <Link href="/demo" className="font-medium text-primary underline">
            su página
          </Link>
          , el turno aparece en su agenda.
        </p>
      </div>
      <DemoEntry />
    </main>
  );
}
