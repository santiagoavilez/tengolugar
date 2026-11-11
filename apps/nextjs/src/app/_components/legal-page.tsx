import Link from "next/link";

import { SITE } from "~/lib/site";

/** Shared shell of the terms and privacy pages: readable width, date, back link. */
export function LegalPage(props: { title: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-10">
      <Link href="/" className="text-sm text-muted-foreground hover:underline">
        ← Volver al inicio
      </Link>
      <h1 className="mt-4 text-3xl font-extrabold tracking-tight">
        {props.title}
      </h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Última actualización: {SITE.legalUpdatedAt}
      </p>
      <div className="mt-8 space-y-4 leading-relaxed [&_h2]:pt-4 [&_h2]:text-lg [&_h2]:font-bold [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1">
        {props.children}
      </div>
    </main>
  );
}

export function ContactEmail() {
  return (
    <a
      href={`mailto:${SITE.contactEmail}`}
      className="font-medium text-primary underline"
    >
      {SITE.contactEmail}
    </a>
  );
}
