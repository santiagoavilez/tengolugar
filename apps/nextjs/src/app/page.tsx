import type { Metadata } from "next";
import Link from "next/link";

import { Button } from "@acme/ui/button";

import type { Testimonial } from "./_components/landing/testimonials";
import { env } from "~/env";
import { SITE } from "~/lib/site";
import { About } from "./_components/landing/about";
import { Faq } from "./_components/landing/faq";
import { Hero } from "./_components/landing/hero";
import { Pains } from "./_components/landing/pains";
import { Pricing } from "./_components/landing/pricing";
import { Testimonials } from "./_components/landing/testimonials";
import { WhatsAppButton } from "./_components/landing/whatsapp-button";

// The same switch that sends the reminders and the booking code: the copy only
// promises WhatsApp while it is on. Read at build time, like every Vercel env
// change, so flipping it needs a redeploy.
const WHATSAPP_REMINDERS = env.WHATSAPP_BOOKING_CODE === "true";

const TITLE = `Agenda de turnos para barberos | ${SITE.name}`;
const DESCRIPTION = WHATSAPP_REMINDERS
  ? "Agenda de turnos para barberos que alquilan box o atienden solos. Tus clientes reservan desde tu link a cualquier hora, con recordatorio por WhatsApp y lista de espera. 30 días gratis."
  : "Agenda de turnos para barberos que alquilan box o atienden solos. Tus clientes reservan desde tu link a cualquier hora, con recordatorio y lista de espera. 30 días gratis.";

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
    body: "Precio y duración de cada corte, los días que atendés y los que no.",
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
// barber's permission, to show it.
const TESTIMONIALS: readonly Testimonial[] = [];

export default function HomePage() {
  return (
    <main>
      <Hero whatsappReminders={WHATSAPP_REMINDERS} />
      <Pains whatsappReminders={WHATSAPP_REMINDERS} />

      <section className="mx-auto max-w-5xl px-4 pb-14">
        <div className="rounded-sheet border p-6 md:p-10">
          <h2 className="text-2xl font-bold tracking-tight">Hacé la cuenta</h2>
          <p className="mt-3 max-w-2xl text-lg">
            Tus huecos de la semana × lo que cobrás el corte = lo que dejás de
            ganar.
          </p>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            {SITE.name} cuesta un corte por mes: con un solo turno extra ya se
            pagó.
          </p>
        </div>
      </section>

      <section id="como-funciona" className="mx-auto max-w-5xl px-4 pb-14">
        <h2 className="text-2xl font-bold tracking-tight">Cómo funciona</h2>
        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="rounded-lg border p-5">
              <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                {i + 1}
              </span>
              <h3 className="mt-3 font-semibold">{step.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-14">
        <div className="rounded-sheet bg-primary px-6 py-10 text-primary-foreground md:px-10">
          <h2 className="text-2xl font-bold tracking-tight">
            Tus clientes son tuyos
          </h2>
          <p className="mt-3 max-w-2xl text-primary-foreground/85">
            Si te cambiás de barbería, actualizás la dirección y tu link sigue
            siendo el mismo, con todos tus clientes. La agenda es tuya, no de la
            barbería.
          </p>
          <p className="mt-3 max-w-2xl text-primary-foreground/85">
            No les escribimos para que vuelvan ni les mandamos publicidad: solo
            les llegan avisos de los turnos que ellos mismos reservaron.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-4 pb-14">
        <div className="grid gap-6 rounded-sheet border bg-secondary p-6 md:grid-cols-[1fr_auto] md:items-center md:p-10">
          <div>
            <p className="text-sm font-semibold text-primary">Demo en vivo</p>
            <h2 className="mt-1 text-2xl font-bold tracking-tight">
              Probalo como si fueras tu cliente
            </h2>
            <p className="mt-2 max-w-xl text-muted-foreground">
              Reservá un turno en la página de Nico, un barbero de demostración,
              y después entrá a su panel para verlo en la agenda. Sin
              registrarte y sin datos reales.
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row md:flex-col">
            <Button asChild size="lg">
              <Link href="/demo">Ver la demo</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/probar">Probar el panel</Link>
            </Button>
          </div>
        </div>
      </section>

      <Pricing features={FEATURES} />
      {TESTIMONIALS.length > 0 && <Testimonials items={TESTIMONIALS} />}
      <Faq whatsappReminders={WHATSAPP_REMINDERS} />
      <About />

      <footer className="border-t">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-4 pb-24 pt-6 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <p>
            © {new Date().getFullYear()} {SITE.name}
          </p>
          <nav aria-label="Legales" className="flex gap-4">
            <Link href="/terminos" className="hover:text-foreground">
              Términos
            </Link>
            <Link href="/privacidad" className="hover:text-foreground">
              Privacidad
            </Link>
          </nav>
        </div>
      </footer>
      <WhatsAppButton floating />
    </main>
  );
}
