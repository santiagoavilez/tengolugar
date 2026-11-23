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
      title: "Reservas las 24 horas.",
      body: "Tus clientes reservan desde tu link aunque estés trabajando.",
    },
    props.whatsappReminders
      ? {
          title: "Recordatorio por WhatsApp.",
          body: "Les llega automático antes del turno.",
        }
      : {
          title: "Recordatorio el día anterior.",
          body: "Les llega un aviso al celu antes del turno.",
        },
    {
      title: "Tu agenda en el celular.",
      body: "Todos tus turnos en un solo lugar.",
    },
  ];
  return (
    <section className="overflow-hidden bg-[hsl(var(--night))] text-white">
      <div className="mx-auto max-w-5xl px-4 pb-16 pt-12 md:pb-24 md:pt-20">
        <h1 className="landing-rise max-w-4xl text-balance text-[2.5rem] font-extrabold leading-[1.02] tracking-[-0.03em] md:text-7xl">
          Dejá de agendar turnos{" "}
          <span className="text-[hsl(var(--mint))]">por WhatsApp</span>
        </h1>
        <p
          style={{ "--rise-delay": "80ms" } as CSSProperties}
          className="landing-rise mt-6 max-w-xl text-lg text-white/80"
        >
          Compartí tu link, tus clientes eligen día y horario, y les llega el
          recordatorio solo. Menos mensajes, menos ausencias.
        </p>
        <p
          style={{ "--rise-delay": "120ms" } as CSSProperties}
          className="landing-rise mt-3 max-w-xl font-semibold text-white"
        >
          Para uñas, pestañas, cejas, peluquería, estética y más.
        </p>
        <div
          style={{ "--rise-delay": "160ms" } as CSSProperties}
          className="landing-rise mt-8 flex flex-col gap-3 sm:flex-row"
        >
          <CreateAgenda variant="secondary" className="font-bold" />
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
          style={{ "--rise-delay": "190ms" } as CSSProperties}
          className="landing-rise mt-3 text-sm text-white/75"
        >
          30 días gratis · Sin tarjeta
        </p>
        {/* The proof right after the offer: a morning filling itself. */}
        <DayRail className="mt-10 md:mt-14" />
        <ul
          // After the day rail's slots, which arrive from 400 to 750 ms.
          style={{ "--rise-delay": "800ms" } as CSSProperties}
          className="landing-rise mt-10 grid max-w-4xl gap-4 md:mt-12 md:grid-cols-3"
        >
          {benefits.map((benefit) => (
            <li key={benefit.title} className="text-white/80">
              <strong className="text-white">{benefit.title}</strong>{" "}
              {benefit.body}
            </li>
          ))}
        </ul>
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
