import Image from "next/image";
import Link from "next/link";

import { Button } from "@acme/ui/button";

import { TRIAL_HREF } from "./create-agenda";

const SECTIONS = [
  { href: "#como-funciona", label: "Cómo funciona" },
  { href: "#precios", label: "Precio" },
  { href: "#preguntas", label: "Preguntas" },
];

/** The landing's own sticky top: the logo, the sections and the trial. */
export function LandingHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4">
        <Link href="/" className="flex min-h-11 items-center">
          <Image
            src="/brand/tengolugar-horizontal.svg"
            alt="Tengo Lugar"
            width={112}
            height={28}
            unoptimized
            priority
          />
        </Link>
        <nav
          aria-label="Secciones"
          className="hidden items-center gap-2 text-sm font-semibold md:flex"
        >
          {SECTIONS.map((section) => (
            <Link
              key={section.href}
              href={section.href}
              className="flex min-h-11 items-center rounded-md px-3 text-muted-foreground hover:text-foreground"
            >
              {section.label}
            </Link>
          ))}
        </nav>
        <Button asChild className="h-11 px-4">
          <Link href={TRIAL_HREF}>Crear mi agenda gratis</Link>
        </Button>
      </div>
    </header>
  );
}
