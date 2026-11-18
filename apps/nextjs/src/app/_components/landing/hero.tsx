import Link from "next/link";
import { BellIcon } from "lucide-react";

import { Button } from "@acme/ui/button";

import { PhoneFrame } from "./phone-frame";

// The theme is light only and has no dark tokens: the hero's night green and
// its mint accent are local to this section.
export function Hero(props: {
  /** WhatsApp reminders are live (`WHATSAPP_BOOKING_CODE`). */
  whatsappReminders: boolean;
}) {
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
          Precio
        </Link>
        <Link href="#preguntas" className="hover:text-white">
          Preguntas
        </Link>
      </nav>
      <div className="mx-auto grid max-w-5xl items-center gap-12 px-4 py-14 md:grid-cols-2 md:py-20">
        <div className="space-y-6">
          <p className="text-sm font-bold uppercase tracking-widest text-[#8FD3B0]">
            Para barberos que alquilan box o atienden solos
          </p>
          <h1 className="text-4xl font-extrabold leading-[1.05] tracking-tight md:text-6xl">
            Llená tus huecos{" "}
            <span className="text-[#8FD3B0]">
              sin contestar WhatsApp mientras cortás.
            </span>
          </h1>
          <p className="max-w-md text-lg text-white/75">
            Tus clientes reservan desde tu link a cualquier hora. Si alguien
            cancela, se le avisa a tu lista de espera.
          </p>
          <div className="flex flex-col flex-wrap gap-3 sm:flex-row">
            <Button asChild size="lg" variant="secondary">
              <Link href="/sign-in">Probar 30 días gratis</Link>
            </Button>
            <Button
              asChild
              size="lg"
              variant="outline"
              className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"
            >
              <Link href="/demo">Ver cómo reserva un cliente</Link>
            </Button>
          </div>
        </div>
        <div className="relative mx-auto h-[33rem] w-[19rem] md:h-[40rem] md:w-[27rem]">
          <PhoneFrame
            shot="page"
            alt="La página de reservas de un barbero, con sus servicios y precios"
            className="absolute left-0 top-0 w-44 [transform:perspective(1400px)_rotateY(16deg)_rotateX(6deg)_rotateZ(-6deg)] md:w-60"
          />
          <PhoneFrame
            shot="booking"
            alt="Un cliente elige día y hora libre para su turno"
            className="absolute right-0 top-12 w-44 [transform:perspective(1400px)_rotateY(-14deg)_rotateX(6deg)_rotateZ(5deg)] md:w-60"
          />
          {/* The barber's push notice and, while it is live, the client's
              WhatsApp reminder, both in the app's real wording. The cards
              hang off the phones' bottom edge so the screens stay visible. */}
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
          {props.whatsappReminders && (
            <div
              aria-hidden="true"
              className="absolute -right-2 bottom-0 w-56 rotate-1 rounded-2xl bg-[#DCF8C6] p-3 text-foreground shadow-2xl md:-right-6 md:w-64 md:p-4"
            >
              <p className="text-xs font-bold uppercase tracking-wide text-[#075E54]">
                WhatsApp · Recordatorio
              </p>
              <p className="mt-1 text-sm">
                Hola Lucas, te recordamos tu turno de mañana a las 10:00 con
                Nico.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
