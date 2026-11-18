import { cn } from "@acme/ui";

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
      alt: "La página del barbero, abierta para reservar a cualquier hora",
    },
  },
  {
    scene:
      "Contestar con la máquina en la mano, o tarde, y que el cliente se vaya con otro.",
    fix: "El cliente reserva solo y a vos te llega el aviso al celu.",
    shot: {
      name: "notifications",
      alt: "Los avisos del barbero: nuevos turnos y cancelaciones",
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
      ? "El día anterior le llega un recordatorio por WhatsApp con un botón para cancelar si no puede ir, así se libera el lugar. Y vos ves quién faltó y cuántas veces."
      : "El día anterior le llega un aviso al celu, o se lo mandás vos por WhatsApp con un toque desde tu agenda. Y vos ves quién faltó y cuántas veces.",
  },
];

// One contrasting card per pain, in order.
const TONES = [
  "bg-primary text-primary-foreground",
  "bg-secondary",
  "bg-foreground text-background",
  "border",
];

/** "¿Te suena?": each everyday problem of a barber who works alone, and its fix. */
export function Pains(props: { whatsappReminders: boolean }) {
  return (
    <section className="mx-auto max-w-5xl px-4 py-14">
      <p className="text-sm font-bold uppercase tracking-widest text-primary">
        ¿Te suena?
      </p>
      <h2 className="mt-2 text-3xl font-extrabold tracking-tight md:text-4xl">
        Lo que te pasa entre corte y corte
      </h2>
      <ul className="mt-8 grid gap-5 md:grid-cols-2">
        {painsFor(props.whatsappReminders).map(({ scene, fix, shot }, i) => (
          <li
            key={scene}
            className={cn(
              "flex flex-col overflow-hidden rounded-sheet p-7",
              shot && "pb-0",
              TONES[i % TONES.length],
            )}
          >
            <h3 className="text-xl font-bold">{scene}</h3>
            <p className="mt-2 opacity-80">{fix}</p>
            {shot && (
              <PhoneFrame
                shot={shot.name}
                alt={shot.alt}
                className="mx-auto -mb-36 mt-8 w-56"
              />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
