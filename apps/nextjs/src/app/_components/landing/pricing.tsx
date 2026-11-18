import { CircleCheckIcon } from "lucide-react";

import { SITE } from "~/lib/site";
import { CreateAgenda } from "./create-agenda";

export function Pricing(props: { features: readonly string[] }) {
  const { founder } = SITE;
  return (
    <section
      id="precios"
      aria-labelledby="precios-titulo"
      className="mx-auto max-w-5xl px-4 pb-14"
    >
      <div className="grid gap-8 rounded-sheet border bg-secondary p-6 md:grid-cols-2 md:p-10">
        <div>
          <h2 id="precios-titulo" className="text-2xl font-bold tracking-tight">
            Precio
          </h2>
          <p className="mt-5 text-4xl font-extrabold tracking-tight">
            ${SITE.monthlyPrice} por mes
          </p>
          <p className="mt-1 text-muted-foreground">Lo mismo que un corte.</p>
          <ul className="mt-5 flex flex-col gap-1 text-sm">
            <li>30 días gratis, sin tarjeta, sin permanencia.</li>
            <li>Pagás en efectivo o por transferencia.</li>
          </ul>
          <p className="mt-5 rounded-md border border-primary/30 bg-background px-3 py-2 text-sm">
            <span className="font-semibold text-primary">
              Fundador (primeros {founder.spots} barberos):
            </span>{" "}
            precio congelado por {founder.frozenMonths} meses y te lo configuro
            en persona.{" "}
            <span className="font-semibold">
              Quedan {founder.spotsLeft} lugares.
            </span>
          </p>
          <p className="mt-4 text-sm text-muted-foreground">
            ¿Conocés a otro barbero? Si se suma y paga, tenés un mes gratis.
          </p>
          <div className="mt-6">
            <CreateAgenda />
          </div>
        </div>
        <div>
          <h3 className="font-semibold">Incluye</h3>
          <ul className="mt-4 flex flex-col gap-3">
            {props.features.map((feature) => (
              <li key={feature} className="flex gap-3 text-sm">
                <CircleCheckIcon
                  aria-hidden
                  className="size-5 shrink-0 text-primary"
                />
                {feature}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
