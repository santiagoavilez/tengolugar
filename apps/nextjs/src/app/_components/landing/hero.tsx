import type { CSSProperties } from "react";
import Link from "next/link";

import { Button } from "@acme/ui/button";

import { SITE } from "~/lib/site";
import { CreateAgenda } from "./create-agenda";
import { DayRail } from "./day-rail";

const SETUP_MESSAGE = `Hola, estoy en Roca o Neuquén y quiero que me ayudes a configurar ${SITE.name}.`;

/** The offer, the trial and the barber's day filling itself. */
export function Hero() {
  return (
    <section className="overflow-hidden bg-[hsl(var(--night))] text-white">
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-12 md:pb-24 md:pt-20">
        <h1 className="landing-rise max-w-4xl text-balance text-[2.5rem] font-extrabold leading-[1.02] tracking-[-0.03em] md:text-7xl">
          Llená tus huecos{" "}
          <span className="text-[hsl(var(--mint))]">
            sin contestar WhatsApp mientras cortás.
          </span>
        </h1>
        <p
          style={{ "--rise-delay": "80ms" } as CSSProperties}
          className="landing-rise mt-6 max-w-xl text-lg text-white/80"
        >
          Para barberos que alquilan box o atienden solos. Tus clientes reservan
          desde tu link a cualquier hora. Si alguien cancela, se le avisa a tu
          lista de espera.
        </p>
        <div
          style={{ "--rise-delay": "160ms" } as CSSProperties}
          className="landing-rise mt-8 flex flex-col gap-3 sm:flex-row"
        >
          <CreateAgenda variant="secondary" />
          <Button
            asChild
            size="lg"
            variant="outline"
            className="h-12 border-white/40 bg-transparent text-base text-white hover:bg-white/10 hover:text-white"
          >
            <Link href="/demo">Ver cómo reserva un cliente</Link>
          </Button>
        </div>
        <p
          style={{ "--rise-delay": "220ms" } as CSSProperties}
          className="landing-rise mt-5 text-sm text-white/75"
        >
          ¿Estás en Roca o Neuquén?{" "}
          <a
            href={`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(SETUP_MESSAGE)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4"
          >
            Te lo dejo andando en tu barbería
          </a>
        </p>
        <DayRail className="mt-12 md:mt-16" />
      </div>
    </section>
  );
}
