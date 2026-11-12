import { CheckCircledIcon } from "@radix-ui/react-icons";

import { SITE } from "~/lib/site";
import { CreateAgenda } from "./create-agenda";

interface PricingProps {
  features: readonly { title: string; body: string }[];
}

export function Pricing({ features }: PricingProps) {
  return (
    <section
      id="precios"
      aria-labelledby="precios-titulo"
      className="mx-auto max-w-5xl px-4 pb-14"
    >
      <div className="grid gap-8 rounded-sheet border bg-secondary p-6 md:grid-cols-2 md:p-10">
        <div>
          <h2 id="precios-titulo" className="text-2xl font-bold tracking-tight">
            Precios
          </h2>
          <p className="mt-3 text-muted-foreground">
            Un solo plan, para tu silla.
          </p>
          <p className="mt-5 text-4xl font-extrabold tracking-tight">
            <span className="text-base font-semibold">ARS</span>{" "}
            {SITE.monthlyPrice}
          </p>
          <p className="mt-1 text-muted-foreground">por mes por barbero</p>
          <p className="mt-4 rounded-md border border-primary/30 bg-background px-3 py-2 text-sm">
            <span className="font-semibold text-primary">Precio fundador:</span>{" "}
            {SITE.founder.discountPercent}% de descuento sobre el precio de
            lista para los primeros {SITE.founder.spots} barberos, mientras
            sigas suscripto.
          </p>
          <div className="mt-6">
            <CreateAgenda />
          </div>
        </div>
        <div>
          <h3 className="font-semibold">Todo esto está incluido</h3>
          <ul className="mt-4 flex flex-col gap-4">
            {features.map(({ title, body }) => (
              <li key={title} className="flex gap-3">
                <CheckCircledIcon
                  aria-hidden
                  className="mt-0.5 size-5 shrink-0 text-primary"
                />
                <div>
                  <p className="text-sm font-semibold">{title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{body}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
