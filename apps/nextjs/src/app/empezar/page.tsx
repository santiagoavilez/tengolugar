import type { Metadata } from "next";
import Link from "next/link";

import { linkHost } from "~/app/agenda/_components/public-config";
import { DraftContainer } from "./_components/draft-container";

export const metadata: Metadata = {
  title: "Armá tu agenda | Tengo Lugar",
  robots: { index: false, follow: false },
};

export default function StartPage() {
  return (
    <main className="mx-auto flex w-full max-w-lg flex-col gap-5 px-4 py-10">
      <Link
        href="/"
        className="self-start text-sm text-muted-foreground hover:underline"
      >
        ← Volver al inicio
      </Link>
      <header className="flex flex-col gap-2">
        <h1 className="text-[1.75rem] font-extrabold">
          Armá tu agenda antes de registrarte
        </h1>
        <p className="text-muted-foreground">
          Cargá un servicio y tus horarios para ver cómo quedaría tu link.
        </p>
      </header>
      <DraftContainer linkHost={linkHost} />
    </main>
  );
}
