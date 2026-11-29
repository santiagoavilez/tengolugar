import type { CSSProperties } from "react";
import Link from "next/link";

import { Button } from "@acme/ui/button";

import { SITE } from "~/lib/site";
import { CreateAgenda } from "./create-agenda";
import { DayRail } from "./day-rail";

const SETUP_MESSAGE = `Hola, estoy en Roca o Neuquén y quiero que me ayudes a configurar ${SITE.name}.`;

/** The offer, the trial and a day of the agenda filling itself. */
export function Hero(props: {
  /** WhatsApp reminders are live (`WHATSAPP_BOOKING_CODE`). */
  whatsappReminders: boolean;
}) {
  const benefits = [
    {
      title: "Reservas las 24 horas",
      body: "Reservan desde tu link mientras atendés.",
    },
    props.whatsappReminders
      ? {
          title: "Recordatorio por WhatsApp el día anterior",
          body: "Les llega antes del turno.",
        }
      : {
          title: "Recordatorio el día anterior",
          body: "Les llega un aviso al celular.",
        },
    {
      title: "Tu agenda en el celular",
      body: "Todos tus turnos en un solo lugar.",
    },
  ];
  return (
    <section className="overflow-hidden bg-[hsl(var(--night))] text-white">
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-6 md:pb-24 md:pt-20">
        <h1 className="landing-rise max-w-4xl text-balance text-4xl font-extrabold leading-tight tracking-[-0.03em] md:text-7xl">
          Que te reserven{" "}
          <span className="text-[hsl(var(--mint))]">mientras atendés</span>
        </h1>
        <p
          style={{ "--rise-delay": "80ms" } as CSSProperties}
          className="landing-rise mt-3 max-w-xl leading-snug text-white/80 md:mt-6 md:text-lg"
        >
          Compartí tu link y tus clientes eligen día y horario solos, a
          cualquier hora. A vos te llega el aviso al celu.
        </p>
        <p
          style={{ "--rise-delay": "120ms" } as CSSProperties}
          className="landing-rise mt-2 max-w-xl text-sm font-semibold text-white md:mt-3 md:text-base"
        >
          Para uñas, pestañas, cejas, peluquería, estética y más.
        </p>
        <div
          style={{ "--rise-delay": "160ms" } as CSSProperties}
          className="landing-rise mt-4 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:gap-3 md:mt-8"
        >
          <CreateAgenda
            variant="secondary"
            className="h-14 text-lg font-bold [--ring:var(--conversion-accent)] [--secondary-foreground:var(--night)] [--secondary:var(--conversion-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[hsl(var(--night))]"
          />
          <Button
            asChild
            size="lg"
            variant="outline"
            className="h-11 border-white/40 bg-transparent text-base text-white hover:bg-white/10 hover:text-white md:h-12"
          >
            <Link href="/demo">Ver cómo reserva un cliente</Link>
          </Button>
        </div>
        <p
          style={{ "--rise-delay": "190ms" } as CSSProperties}
          className="landing-rise mt-2 text-sm text-white/75 md:mt-3"
        >
          30 días gratis · Sin tarjeta
        </p>
        <Link
          href="/empezar"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-white underline underline-offset-4"
        >
          Armá tu agenda antes de registrarte
        </Link>
        <ul
          role="list"
          aria-label="Beneficios"
          style={{ "--rise-delay": "240ms" } as CSSProperties}
          className="landing-rise mt-5 grid max-w-4xl gap-3 md:mt-10 md:grid-cols-3 md:gap-4"
        >
          {benefits.map((benefit) => (
            <li key={benefit.title}>
              <strong className="block text-xl font-extrabold leading-tight text-[hsl(var(--conversion-accent))]">
                {benefit.title}
              </strong>
              <p className="text-sm text-white/80 md:text-base">
                {benefit.body}
              </p>
            </li>
          ))}
        </ul>
        <DayRail className="mt-8 md:mt-14" />
        <p
          style={{ "--rise-delay": "850ms" } as CSSProperties}
          className="landing-rise mt-6 text-sm text-white/75"
        >
          ¿Estás en Roca o Neuquén?{" "}
          <a
            href={`https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(SETUP_MESSAGE)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center font-semibold text-white underline underline-offset-4"
          >
            Te lo dejo andando en persona
          </a>
        </p>
      </div>
    </section>
  );
}
