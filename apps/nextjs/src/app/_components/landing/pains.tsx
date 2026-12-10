import type { CSSProperties } from "react";
import { BellIcon } from "lucide-react";

import type { PhoneShot } from "./phone-frame";
import { PhoneFrame } from "./phone-frame";

interface Pain {
  scene: string;
  fix: string;
  shot?: { name: PhoneShot; alt: string };
}

const painsFor = (whatsappReminders: boolean): Pain[] => [
  {
    scene: "El hueco de la mañana que nadie llena.",
    fix: "Tu link está abierto las 24 h. Si alguien cancela, se le avisa a tu lista de espera.",
    shot: {
      name: "page",
      alt: "Tu página, abierta para reservar a cualquier hora",
    },
  },
  {
    scene:
      "Contestar con las manos ocupadas, o tarde, y que el cliente se vaya con otro.",
    fix: "El cliente reserva solo y a vos te llega el aviso al celu.",
    shot: {
      name: "notifications",
      alt: "Los avisos que te llegan: nuevos turnos y cancelaciones",
    },
  },
  {
    scene: "La agenda en la cabeza y turnos que se pisan.",
    fix: "Agenda del día y de la semana. Bloqueás un horario con un toque.",
    shot: {
      name: "agenda",
      alt: "La agenda del día con los turnos reservados",
    },
  },
  {
    scene: "El que no viene y no avisa.",
    fix: whatsappReminders
      ? "Antes del turno le llega un recordatorio por WhatsApp con un botón para cancelar si no puede ir, así se libera el lugar. Y vos ves quién faltó y cuántas veces."
      : "Antes del turno le llega un aviso al celu, o se lo mandás vos por WhatsApp con un toque desde tu agenda. Y vos ves quién faltó y cuántas veces.",
  },
];

/** What the client sees the day before, in the app's real wording. */
function Reminder(props: { whatsapp: boolean }) {
  if (props.whatsapp)
    return (
      <div className="w-64 rounded-2xl rounded-tl-sm bg-[#DCF8C6] p-4 text-sm text-foreground shadow-lg">
        Hola Lucía, te recordamos tu turno de mañana a las 10:00 con Vicky.
      </div>
    );
  return (
    <div className="flex w-64 gap-3 rounded-2xl bg-background p-4 text-foreground shadow-lg">
      <BellIcon aria-hidden="true" className="mt-0.5 size-5 text-primary" />
      <div className="text-sm">
        <p className="font-bold">Mañana tenés turno</p>
        <p className="text-muted-foreground">
          Lifting de pestañas con Vicky a las 10:00
        </p>
      </div>
    </div>
  );
}

/** Each everyday problem of a professional who works alone, and its fix. */
export function Pains(props: { whatsappReminders: boolean }) {
  return (
    <section className="mx-auto max-w-5xl px-4 py-16 md:py-24">
      <h2 className="max-w-2xl text-balance text-3xl font-extrabold tracking-[-0.02em] md:text-5xl">
        Lo que te pasa entre turno y turno
      </h2>
      <ul className="mt-10 flex flex-col gap-6">
        {painsFor(props.whatsappReminders).map(({ scene, fix, shot }, i) => (
          <li
            key={scene}
            // Each card sticks a bit lower, so the next one stacks over it.
            style={{ "--stack-index": i } as CSSProperties}
            className="pains-card grid overflow-hidden rounded-sheet border bg-secondary px-6 pt-7 md:grid-cols-[1fr_15rem] md:gap-10 md:px-10 md:pt-10"
          >
            <div className="pb-8 md:pb-10">
              <h3 className="text-balance text-2xl font-extrabold tracking-[-0.02em] md:text-3xl">
                {scene}
              </h3>
              <p className="mt-3 max-w-prose text-lg text-muted-foreground">
                {fix}
              </p>
            </div>
            {shot ? (
              <PhoneFrame
                shot={shot.name}
                alt={shot.alt}
                className="mx-auto -mb-32 w-52 md:-mb-24 md:w-60"
              />
            ) : (
              <div aria-hidden="true" className="pb-8 md:pb-10">
                <Reminder whatsapp={props.whatsappReminders} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
