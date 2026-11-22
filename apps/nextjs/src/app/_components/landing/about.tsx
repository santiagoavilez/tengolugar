import { SITE } from "~/lib/site";
import { CreateAgenda } from "./create-agenda";
import { WhatsAppButton } from "./whatsapp-button";

/** Who is behind it, and the page's closing trial. */
export function About() {
  return (
    <section className="mx-auto max-w-5xl px-4 py-16 md:py-24">
      <div className="max-w-2xl">
        <h2 className="text-3xl font-extrabold tracking-[-0.02em] md:text-5xl">
          Quién está detrás
        </h2>
        <p className="mt-6 text-lg text-muted-foreground">
          Soy {SITE.owner}, desarrollador de Argentina. Estoy construyendo esta
          herramienta con profesionales que trabajan con turnos, para que
          organizar la agenda sea una tarea menos entre cliente y cliente.
        </p>
        <p className="mt-3 text-lg text-muted-foreground">
          Si tenés una duda o algo de tu día a día que la agenda todavía no
          resuelve, hablá conmigo directamente. Me sirve escucharte.
        </p>
        <p className="mt-6 text-2xl font-extrabold tracking-[-0.02em]">
          Si estás en Roca o Neuquén, te lo dejo andando en persona, donde
          atiendas.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
          <CreateAgenda />
          <WhatsAppButton />
        </div>
        <a
          href={`mailto:${SITE.contactEmail}`}
          className="mt-4 inline-flex min-h-11 items-center break-all text-primary underline underline-offset-4"
        >
          {SITE.contactEmail}
        </a>
      </div>
    </section>
  );
}
