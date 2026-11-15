import type { Metadata } from "next";
import Link from "next/link";
import {
  BellIcon,
  CalendarIcon,
  CircleCheckIcon,
  ClockIcon,
  LinkIcon,
  ShieldCheckIcon,
  UserIcon,
} from "lucide-react";

import { Button } from "@acme/ui/button";

import type { Feature } from "./_components/landing/feature-cards";
import { SITE } from "~/lib/site";
import { About } from "./_components/landing/about";
import { Faq } from "./_components/landing/faq";
import { FeatureCards } from "./_components/landing/feature-cards";
import { Hero } from "./_components/landing/hero";
import { Pricing } from "./_components/landing/pricing";
import { WhatsAppButton } from "./_components/landing/whatsapp-button";

const TITLE = `${SITE.name}: la agenda de turnos para barberos independientes`;
const DESCRIPTION =
  "Compartí tu link y tus clientes reservan solos. Avisos en tu celular, recordatorio automático por WhatsApp y lista de espera.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  // The layout's openGraph is replaced whole, so the landing words its own.
  openGraph: {
    type: "website",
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

const FEATURES: readonly Feature[] = [
  {
    icon: LinkIcon,
    title: "Tu link de reservas",
    body: "Una página con tu foto, tus servicios y tus horarios libres. Tus clientes no necesitan crear una cuenta.",
    shot: "page",
  },
  {
    icon: BellIcon,
    title: "Avisos en tu celular",
    body: "Te enterás al instante cuando alguien reserva o cancela.",
    shot: "notifications",
  },
  {
    icon: CalendarIcon,
    title: "Agenda del día y de la semana",
    body: "Bloqueás un horario con un toque y ves de un vistazo los huecos libres.",
    shot: "agenda",
  },
  {
    icon: ClockIcon,
    title: "Recordatorio automático por WhatsApp",
    body: "El día anterior le llega solo a tu cliente, sin que tengas que escribirle.",
  },
  {
    icon: ShieldCheckIcon,
    title: "Código de confirmación por WhatsApp",
    body: "Tu cliente confirma el turno con un código que le llega por WhatsApp.",
  },
  {
    icon: UserIcon,
    title: "Lista de espera",
    body: "Si no encuentra horario, el cliente se anota. Si alguien cancela, le ofrecemos el lugar.",
  },
  {
    icon: CircleCheckIcon,
    title: "Ausencias a la vista",
    body: "Marcás quién vino y quién no, y ves cuántos faltaron en el mes.",
  },
];

export default function HomePage() {
  return (
    <main>
      <Hero />

      <section id="como-funciona" className="mx-auto max-w-5xl px-4 py-14">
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

      <FeatureCards features={FEATURES} />

      <section className="mx-auto max-w-5xl px-4 pb-14">
        <div className="rounded-sheet bg-primary px-6 py-10 text-primary-foreground md:px-10">
          <h2 className="text-2xl font-bold tracking-tight">
            Si te cambiás de barbería, tus clientes te siguen
          </h2>
          <p className="mt-3 max-w-2xl text-primary-foreground/85">
            La agenda es tuya, no de la barbería. Actualizás la dirección y tu
            link sigue siendo el mismo, con todos tus clientes.
          </p>
          <div className="mt-6">
            <Button asChild size="lg" variant="secondary">
              <Link href="/sign-in">Crear mi agenda</Link>
            </Button>
          </div>
        </div>
      </section>

      <Pricing features={FEATURES} />
      <Faq />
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
