import { CircleCheckIcon } from "lucide-react";

import { PLAN_LIMITS, TRIAL_DAYS } from "@acme/db/access-rules";

import { SITE } from "~/lib/site";
import { CreateAgenda } from "./create-agenda";

/** One line of the price board: the name, a dotted leader, the price. */
function BoardLine(props: { name: string; price: string }) {
  return (
    <p className="flex items-baseline gap-3 text-xl font-bold md:text-2xl">
      <span>{props.name}</span>
      <span
        aria-hidden="true"
        className="flex-1 border-b-2 border-dotted border-white/30"
      />
      <span className="tabular-nums text-[hsl(var(--mint))]">
        {props.price}
      </span>
    </p>
  );
}

/** What a paid plan adds, from the same limits the API enforces. */
const paidLine = (plan: "basico" | "pro", whatsapp: boolean) => {
  const limits = PLAN_LIMITS[plan];
  const messages = whatsapp
    ? `${limits.whatsapp} mensajes de WhatsApp y ${limits.copilot} consultas al asistente por mes`
    : `${limits.copilot} consultas al asistente por mes`;
  const deposit = limits.deposits ? " · cobro de seña" : "";
  return `${messages} · ${limits.galleryPhotos} fotos${deposit}`;
};

/** One plan: its board line and what it includes. */
function Plan(props: { name: string; price: string; detail: string }) {
  return (
    <div>
      <BoardLine name={props.name} price={props.price} />
      <p className="mt-1 text-sm text-white/75">{props.detail}</p>
    </div>
  );
}

/** The plans, set like the price board on a shop wall. */
export function Pricing(props: {
  features: readonly string[];
  /** Mention WhatsApp messages only while they are sent (`WHATSAPP_BOOKING_CODE`). */
  whatsappReminders: boolean;
}) {
  const { founder } = SITE;
  // "Quedan 10 de 10" says nobody joined yet: the count shows once one did.
  const spotsTaken = founder.spotsLeft < founder.spots;
  return (
    <section
      id="precios"
      aria-labelledby="precios-titulo"
      className="mx-auto max-w-5xl px-4 py-16 md:py-24"
    >
      <div className="grid gap-10 rounded-sheet bg-[hsl(var(--night))] p-6 text-white md:grid-cols-[3fr_2fr] md:p-12">
        <div>
          <h2
            id="precios-titulo"
            className="text-3xl font-extrabold tracking-[-0.02em] md:text-5xl"
          >
            Precio
          </h2>
          <div className="mt-8 flex flex-col gap-4">
            <Plan
              name="Free"
              price="$0"
              detail={`Turnos ilimitados desde tu link · ${PLAN_LIMITS.free.copilot} consultas al asistente por mes · ${PLAN_LIMITS.free.galleryPhotos} fotos`}
            />
            <Plan
              name="Básico"
              price={`$${SITE.prices.basico} por mes`}
              detail={paidLine("basico", props.whatsappReminders)}
            />
            <Plan
              name="Pro"
              price={`$${SITE.prices.pro} por mes`}
              detail={paidLine("pro", props.whatsappReminders)}
            />
          </div>
          <ul className="mt-8 flex flex-col gap-1 text-white/80">
            <li>
              {TRIAL_DAYS} días gratis con todo lo de Pro, sin tarjeta. Después
              seguís en Free si no elegís un plan.
            </li>
            <li>Pagás en efectivo o por transferencia.</li>
          </ul>
          <p className="mt-6 rounded-xl border border-white/20 px-4 py-3">
            <span className="font-bold text-[hsl(var(--mint))]">
              Fundador (primeros {founder.spots} profesionales):
            </span>{" "}
            precio congelado por {founder.frozenMonths} meses y te lo configuro
            en persona.
            {spotsTaken && (
              <span className="font-bold">
                {" "}
                Quedan {founder.spotsLeft} lugares.
              </span>
            )}
          </p>
          <p className="mt-4 text-sm text-white/75">
            ¿Conocés a alguien que trabaje con turnos? Si se suma y paga, tenés
            un mes gratis.
          </p>
          <div className="mt-8">
            <CreateAgenda variant="secondary" className="font-bold" />
          </div>
        </div>
        <div>
          <h3 className="font-bold">Incluye</h3>
          <ul className="mt-4 flex flex-col gap-3">
            {props.features.map((feature) => (
              <li key={feature} className="flex gap-3 text-white/85">
                <CircleCheckIcon
                  aria-hidden="true"
                  className="size-5 shrink-0 text-[hsl(var(--mint))]"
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
