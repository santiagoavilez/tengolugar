import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@acme/ui/button";

import type { Testimonial } from "./_components/landing/testimonials";
import { env } from "~/env";
import { SITE } from "~/lib/site";
import { About } from "./_components/landing/about";
import { CostCalculator } from "./_components/landing/cost-calculator";
import { Faq } from "./_components/landing/faq";
import { Hero } from "./_components/landing/hero";
import { LandingHeader } from "./_components/landing/landing-header";
import { Pains } from "./_components/landing/pains";
import { PhoneFrame } from "./_components/landing/phone-frame";
import { Pricing } from "./_components/landing/pricing";
import { Testimonials } from "./_components/landing/testimonials";
import { WhatsAppButton } from "./_components/landing/whatsapp-button";

// The same switch that sends the reminders and the booking code: the copy only
// promises WhatsApp while it is on. Read at build time, like every Vercel env
// change, so flipping it needs a redeploy.
const WHATSAPP_REMINDERS = env.WHATSAPP_BOOKING_CODE === "true";

const TITLE = WHATSAPP_REMINDERS
  ? `${SITE.name} · Agenda online con recordatorios por WhatsApp`
  : `${SITE.name} · Agenda online con recordatorios`;
const DESCRIPTION = WHATSAPP_REMINDERS
  ? "Tus clientes reservan solos desde tu link y reciben un recordatorio por WhatsApp. Para uñas, pestañas, peluquería y estética. 30 días gratis."
  : "Tus clientes reservan solos desde tu link y reciben un recordatorio el día anterior. Para uñas, pestañas, peluquería y estética. 30 días gratis.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  // The layout's openGraph is replaced whole, so the landing words its own.
  openGraph: {
    type: "website",
    url: "/",
    siteName: SITE.name,
    locale: "es_AR",
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: "/api/og", width: 1200, height: 630, alt: SITE.name }],
  },
};

const STEPS = [
  {
    title: "Cargá tus servicios y horarios",
    body: "Precio y duración de cada servicio, los días que atendés y los que no.",
  },
  {
    title: "Compartí tu link",
    body: "En tu Instagram, tu estado de WhatsApp o donde quieras.",
  },
  {
    title: "Tus clientes reservan solos",
    body: "Eligen servicio, día y hora libre. A vos te llega el aviso.",
  },
];

/** Every feature once, without descriptions: the pains section explains them. */
const FEATURES = [
  "Tu link de reservas, sin que el cliente cree cuenta",
  "Avisos en tu celular cuando reservan o cancelan",
  "Agenda del día y de la semana",
  "Bloqueos de horario con un toque",
  WHATSAPP_REMINDERS
    ? "Recordatorio por WhatsApp el día anterior"
    : "Recordatorio el día anterior",
  "Lista de espera",
  "Cancelación y cambio de turno desde el link del cliente",
  "Ausencias e historial de cada cliente",
];

// The section stays hidden while this is empty: add only real quotes, with the
// professional's permission, to show it.
const TESTIMONIALS: readonly Testimonial[] = [];

export default function HomePage() {
  return (
    <div className="landing">
      <LandingHeader />
      <main>
        <Hero whatsappReminders={WHATSAPP_REMINDERS} />
        <Pains whatsappReminders={WHATSAPP_REMINDERS} />

        <section id="demo" className="border-y bg-secondary">
          <div className="mx-auto grid max-w-5xl items-center gap-10 px-4 py-16 md:grid-cols-[1fr_auto] md:py-24">
            <div>
              <h2 className="text-3xl font-extrabold tracking-[-0.02em] md:text-5xl">
                Probalo como si fueras tu cliente
              </h2>
              <p className="mt-4 max-w-xl text-lg text-muted-foreground">
                Reservá un turno en la página de Vicky, una profesional de
                demostración, y después entrá a su agenda para verlo anotado.
                Sin registrarte y sin datos reales.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg" className="h-12 text-base">
                  <Link href="/demo">Ver cómo reserva un cliente</Link>
                </Button>
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="h-12 bg-background text-base"
                >
                  <Link href="/probar">Ver la agenda de Vicky</Link>
                </Button>
              </div>
            </div>
            <PhoneFrame
              shot="booking"
              alt="Un cliente elige día y hora libre para su turno"
              className="mx-auto w-52 md:w-60"
            />
          </div>
        </section>

        <section
          id="como-funciona"
          className="mx-auto max-w-5xl px-4 py-16 md:py-24"
        >
          <h2 className="text-3xl font-extrabold tracking-[-0.02em] md:text-5xl">
            Cómo funciona
          </h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map((step, i) => (
              <li
                key={step.title}
                className="border-t-2 border-foreground pt-4"
              >
                <span className="text-5xl font-extrabold tabular-nums text-primary">
                  {i + 1}
                </span>
                <h3 className="mt-2 text-xl font-bold">{step.title}</h3>
                <p className="mt-1 text-muted-foreground">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="mx-auto max-w-5xl px-4">
          <div className="rounded-sheet bg-primary px-6 py-12 text-primary-foreground md:px-12 md:py-16">
            <h2 className="text-3xl font-extrabold tracking-[-0.02em] md:text-5xl">
              Tus clientes son tuyos
            </h2>
            <p className="mt-4 max-w-2xl text-lg text-primary-foreground/85">
              Si cambiás de lugar de trabajo, actualizás la dirección y tu link
              sigue siendo el mismo, con todos tus clientes. La agenda es tuya,
              no del lugar donde atendés.
            </p>
            <p className="mt-3 max-w-2xl text-lg text-primary-foreground/85">
              No les escribimos para que vuelvan ni les mandamos publicidad:
              solo les llegan avisos de los turnos que ellos mismos reservaron.
            </p>
          </div>
        </section>

        <CostCalculator />
        <Pricing features={FEATURES} />
        {TESTIMONIALS.length > 0 && <Testimonials items={TESTIMONIALS} />}
        <Faq whatsappReminders={WHATSAPP_REMINDERS} />
        <About />
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-4 pb-24 pt-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {SITE.name}
          </p>
          <nav aria-label="Legales" className="flex gap-2">
            <Link
              href="/terminos"
              className="inline-flex min-h-11 items-center px-2 hover:text-foreground"
            >
              Términos
            </Link>
            <Link
              href="/privacidad"
              className="inline-flex min-h-11 items-center px-2 hover:text-foreground"
            >
              Privacidad
            </Link>
          </nav>
        </div>
      </footer>
      <WhatsAppButton floating />
    </div>
  );
}
