import { SITE } from "~/lib/site";
import { WhatsAppButton } from "./whatsapp-button";

export function About() {
  return (
    <section className="mx-auto max-w-5xl px-4 pb-14">
      <div className="rounded-sheet border p-6 md:p-10">
        <h2 className="text-2xl font-bold tracking-tight">Quién está detrás</h2>
        <p className="mt-4 max-w-2xl text-muted-foreground">
          Soy {SITE.owner}, desarrollador de Argentina. Estoy construyendo esta
          herramienta con barberos para que organizar los turnos sea una tarea
          menos entre corte y corte.
        </p>
        <p className="mt-3 max-w-2xl text-muted-foreground">
          Si tenés una duda o algo de tu día a día que la agenda todavía no
          resuelve, hablá conmigo directamente. Me sirve escucharte.
        </p>
        <p className="mt-3 max-w-2xl font-semibold">
          Si estás en Roca o Neuquén, paso por tu barbería y te lo dejo andando.
        </p>
        <div className="mt-6 flex flex-col items-start gap-4">
          <a
            href={`mailto:${SITE.contactEmail}`}
            className="break-all text-primary underline underline-offset-4"
          >
            {SITE.contactEmail}
          </a>
          <WhatsAppButton />
        </div>
      </div>
    </section>
  );
}
