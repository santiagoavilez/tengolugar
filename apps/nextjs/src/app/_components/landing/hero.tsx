import Link from "next/link";
import { BellIcon, CheckIcon } from "lucide-react";

import { Button } from "@acme/ui/button";

import { PhoneFrame } from "./phone-frame";

const PROMISES = [
  "Tus clientes no crean cuenta",
  "Recordatorio automático por WhatsApp",
  "Lista de espera",
];

// The theme is light only and has no dark tokens: the hero's night green and
// its mint accent are local to this section.
export function Hero() {
  return (
    <section className="overflow-hidden bg-[#0E1C16] text-white">
      <nav
        aria-label="Secciones"
        className="mx-auto flex max-w-5xl flex-wrap gap-x-6 gap-y-3 px-4 pt-5 text-sm font-semibold text-white/80"
      >
        <Link href="#como-funciona" className="hover:text-white">
          Cómo funciona
        </Link>
        <Link href="#precios" className="hover:text-white">
          Precios
        </Link>
        <Link href="#preguntas" className="hover:text-white">
          Preguntas
        </Link>
      </nav>
      <div className="mx-auto grid max-w-5xl items-center gap-12 px-4 py-14 md:grid-cols-2 md:py-20">
        <div className="space-y-6">
          <p className="text-sm font-bold uppercase tracking-widest text-[#8FD3B0]">
            Para barberos independientes
          </p>
          <h1 className="text-5xl font-extrabold leading-[1.05] tracking-tight md:text-6xl">
            Tu agenda, tu link,{" "}
            <span className="text-[#8FD3B0]">tus clientes.</span>
          </h1>
          <p className="max-w-md text-lg text-white/75">
            Compartí tu link y tus clientes reservan solos, a cualquier hora.
            Sin ida y vuelta por WhatsApp para encontrar un horario.
          </p>
          <div className="flex flex-col flex-wrap gap-3 sm:flex-row">
            <Button asChild size="lg" variant="secondary">
              <Link href="/sign-in">Crear mi agenda</Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"
            >
              <Link href="/demo">Ver la demo</Link>
            </Button>
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/75">
            {PROMISES.map((promise) => (
              <li key={promise} className="flex items-center gap-2">
                <CheckIcon aria-hidden className="size-4 text-[#8FD3B0]" />
                {promise}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative mx-auto h-[33rem] w-[19rem] md:h-[40rem] md:w-[27rem]">
          <PhoneFrame
            shot="page"
            className="absolute left-0 top-0 w-44 [transform:perspective(1400px)_rotateY(16deg)_rotateX(6deg)_rotateZ(-6deg)] md:w-60"
          />
          <PhoneFrame
            shot="booking"
            className="absolute right-0 top-12 w-44 [transform:perspective(1400px)_rotateY(-14deg)_rotateX(6deg)_rotateZ(5deg)] md:w-60"
          />
          {/* The barber's push notice, in the app's wording, and the two
              WhatsApp messages the client gets (illustrative wording). The
              cards hang off the phones' bottom edge so the screens stay
              visible. */}
          <div
            aria-hidden="true"
            className="absolute -left-2 top-[21rem] w-44 -rotate-2 rounded-2xl bg-background p-3 text-foreground shadow-2xl md:-left-16 md:top-[27rem] md:w-56 md:p-4"
          >
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-primary">
              <BellIcon className="size-4" />
              Nuevo turno
            </p>
            <p className="mt-1 text-sm font-semibold">
              Lucas Pérez · Corte · vie 13/11 10:00
            </p>
          </div>
          <div
            aria-hidden="true"
            className="absolute -right-2 bottom-0 flex w-56 rotate-1 flex-col gap-2 text-foreground md:-right-6 md:w-64"
          >
            {/* Phones are too narrow for both bubbles. */}
            <div className="hidden rounded-2xl bg-[#DCF8C6] p-4 shadow-2xl md:block">
              <p className="text-xs font-bold uppercase tracking-wide text-[#075E54]">
                WhatsApp · Código de confirmación
              </p>
              <p className="mt-1 text-sm">
                Tu código para confirmar el turno con Nico Ferreyra es{" "}
                <span className="font-bold tabular-nums">482 915</span>.
              </p>
            </div>
            <div className="rounded-2xl bg-[#DCF8C6] p-3 shadow-2xl md:p-4">
              <p className="text-xs font-bold uppercase tracking-wide text-[#075E54]">
                WhatsApp · Recordatorio
              </p>
              <p className="mt-1 text-sm">
                Hola Lucas, mañana a las 10:00 tenés turno con Nico. ¿Confirmás?
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
