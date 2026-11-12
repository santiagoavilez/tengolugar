import type { Metadata } from "next";
import Link from "next/link";
import {
  BellIcon,
  CalendarIcon,
  CheckCircledIcon,
  ClockIcon,
  Link2Icon,
  PersonIcon,
} from "@radix-ui/react-icons";

import { Button } from "@acme/ui/button";

import { SITE } from "~/lib/site";
import { About } from "./_components/landing/about";
import { AgendaPreview } from "./_components/landing/agenda-preview";
import { BookingNoticePreview } from "./_components/landing/booking-notice-preview";
import { BookingPreview } from "./_components/landing/booking-preview";
import { CreateAgenda } from "./_components/landing/create-agenda";
import { Faq } from "./_components/landing/faq";
import { PhoneFrame } from "./_components/landing/phone-frame";
import { Pricing } from "./_components/landing/pricing";
import { WhatsAppButton } from "./_components/landing/whatsapp-button";

export const metadata: Metadata = {
  title: `${SITE.name}: la agenda de turnos para barberos independientes`,
  description:
    "Compartí tu link y tus clientes reservan solos. Avisos en tu celular, recordatorio el día anterior y lista de espera.",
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

const FEATURES = [
  {
    icon: Link2Icon,
    title: "Tu link de reservas",
    body: "Una página con tu foto, tus servicios y tus horarios libres. Tus clientes no necesitan crear una cuenta.",
  },
  {
    icon: BellIcon,
    title: "Avisos en tu celular",
    body: "Te enterás al instante cuando alguien reserva o cancela.",
  },
  {
    icon: ClockIcon,
    title: "Recordatorio el día anterior",
    body: "Por aviso en el celular del cliente o con un toque desde tu WhatsApp.",
  },
  {
    icon: PersonIcon,
    title: "Lista de espera",
    body: "Si no encuentra horario, el cliente se anota. Si alguien cancela, le ofrecemos el lugar.",
  },
  {
    icon: CheckCircledIcon,
    title: "Ausencias a la vista",
    body: "Marcás quién vino y quién no, y ves cuántos faltaron en el mes.",
  },
  {
    icon: CalendarIcon,
    title: "Agenda del día y de la semana",
    body: "Bloqueás un horario con un toque y ves de un vistazo los huecos libres.",
  },
];

export default function HomePage() {
  return (
    <main>
      <nav
        aria-label="Secciones"
        className="mx-auto flex max-w-5xl flex-wrap gap-x-6 gap-y-3 px-4 py-4 text-sm font-semibold"
      >
        <Link href="#como-funciona" className="hover:text-primary">
          Cómo funciona
        </Link>
        <Link href="#precios" className="hover:text-primary">
          Precios
        </Link>
        <Link href="#preguntas" className="hover:text-primary">
          Preguntas
        </Link>
      </nav>
      <section className="bg-secondary">
        <div className="mx-auto grid max-w-5xl items-center gap-10 px-4 py-14 md:grid-cols-2 md:py-20">
          <div className="space-y-5">
            <p className="text-sm font-semibold text-primary">
              Para barberos independientes
            </p>
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight md:text-5xl">
              Tu agenda, tu link, tus clientes.
            </h1>
            <p className="text-lg text-muted-foreground">
              Compartí tu link y tus clientes reservan solos, a cualquier hora.
              Sin ida y vuelta por WhatsApp para encontrar un horario.
            </p>
            <div className="flex flex-col flex-wrap gap-3 sm:flex-row">
              <CreateAgenda />
              <Button asChild size="lg" variant="outline">
                <Link href="/demo">Ver la demo</Link>
              </Button>
            </div>
          </div>
          <PhoneFrame>
            <AgendaPreview />
          </PhoneFrame>
        </div>
      </section>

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

      <section className="mx-auto max-w-5xl px-4 pb-14">
        <h2 className="text-2xl font-bold tracking-tight">
          Todo lo que necesitás para tu silla
        </h2>
        <ul className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-2 md:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, body }) => (
            <li key={title}>
              <Icon aria-hidden className="size-5 text-primary" />
              <h3 className="mt-2 font-semibold">{title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{body}</p>
            </li>
          ))}
        </ul>
      </section>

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

      <section className="mx-auto max-w-5xl px-4 pb-14">
        <h2 className="text-2xl font-bold tracking-tight">Así se ve</h2>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Tu cliente elige un horario y vos seguís con tu día. Estas pantallas
          de ejemplo muestran el recorrido, con datos ilustrativos.
        </p>
        <div className="mt-8 grid gap-10 sm:grid-cols-2">
          <figure className="min-w-0">
            <PhoneFrame>
              <BookingPreview />
            </PhoneFrame>
            <figcaption className="mt-4 text-center text-sm text-muted-foreground">
              Tu página: servicios, precios y horarios libres.
            </figcaption>
          </figure>
          <figure className="min-w-0">
            <PhoneFrame>
              <BookingNoticePreview />
            </PhoneFrame>
            <figcaption className="mt-4 text-center text-sm text-muted-foreground">
              Tu celular: un aviso cuando entra una reserva.
            </figcaption>
          </figure>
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
