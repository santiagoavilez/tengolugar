import Link from "next/link";
import { ChevronDownIcon } from "lucide-react";

import { PLAN_LIMITS } from "@acme/db/access-rules";

import { SITE } from "~/lib/site";

const questionsFor = (whatsappReminders: boolean) => [
  {
    group: "Vos y tus clientes",
    question: "¿Mi cliente necesita una cuenta?",
    answer:
      "No necesita crear una cuenta. Entra a tu link, elige el servicio y un horario libre, y deja sus datos para reservar.",
  },
  {
    group: "Vos y tus clientes",
    question: "¿De qué número les llega el WhatsApp a mis clientes?",
    answer: whatsappReminders
      ? `Del número de ${SITE.name}, no del tuyo. Les llega el código para confirmar su número cuando reservan y el recordatorio antes del turno, sin que tengas que escribirles. Si activaron las notificaciones, el recordatorio les llega como aviso en el celular.`
      : "Por ahora no les llega nada automático por WhatsApp. El recordatorio les llega como aviso en el celular si lo activaron; si no, tu agenda te marca a quién recordarle y abre tu WhatsApp con el mensaje listo.",
  },
  {
    group: "Vos y tus clientes",
    question: "¿Les escribe a mis clientes para que vuelvan?",
    answer:
      "No. No les mandamos publicidad ni mensajes para que vuelvan. Solo les llegan avisos de los turnos que ellos mismos reservaron.",
  },
  {
    group: "Vos y tus clientes",
    question: "¿Puedo bloquear horarios?",
    answer:
      "Sí. Bloqueás el tiempo que necesitás desde tu agenda para que no se pueda reservar. También definís tus días y horarios de atención.",
  },
  {
    group: "Vos y tus clientes",
    question: "¿Mis clientes pueden cancelar o cambiar el turno?",
    answer:
      "Sí, desde el link de su reserva, sin escribirte. Vos elegís hasta cuántas horas antes pueden hacerlo, y te llega el aviso.",
  },
  {
    group: "Precio y prueba",
    question: "¿Cuánto cuesta?",
    answer: `Hay tres planes: Free ($0), Básico ($${SITE.prices.basico} por mes) y Pro ($${SITE.prices.pro} por mes). Todos toman turnos sin límite y traen el asistente (${PLAN_LIMITS.free.copilot} consultas por mes en Free); los pagos suman mensajes, más consultas, fotos y, en Pro, la seña. Los primeros ${SITE.founder.spots} profesionales tienen el precio congelado por ${SITE.founder.frozenMonths} meses.`,
  },
  {
    group: "Precio y prueba",
    question: "¿Qué pasa cuando termina la prueba?",
    answer:
      "Tus datos quedan y seguís en el plan Free: tu link sigue tomando turnos, sin límite. Lo que suman los planes pagos vuelve cuando pasás a Básico o Pro.",
  },
  {
    group: "Precio y prueba",
    question: "¿Tengo que pagar con tarjeta?",
    answer: "No. Pagás en efectivo o por transferencia.",
  },
  {
    group: "Precio y prueba",
    question: "¿Me ayudás a configurarlo?",
    answer:
      "Sí. Escribime por WhatsApp y lo dejamos andando juntos: tus servicios, tus horarios y tu link.",
  },
  {
    group: "Vos y tus clientes",
    question: "¿Los datos de mis clientes son privados?",
    answer: (
      <>
        Cada profesional ve solamente los datos de sus propios clientes. No
        vendemos datos ni los usamos para publicidad. Podés consultar cómo los
        cuidamos y cómo pedir acceso, corrección o eliminación en la{" "}
        <Link
          href="/privacidad"
          className="text-primary underline underline-offset-4"
        >
          Política de privacidad
        </Link>
        .
      </>
    ),
  },
];

// Two groups instead of ten flat questions.
const GROUPS = ["Vos y tus clientes", "Precio y prueba"];

export function Faq(props: {
  /** WhatsApp reminders are live (`WHATSAPP_BOOKING_CODE`). */
  whatsappReminders: boolean;
}) {
  const questions = questionsFor(props.whatsappReminders);
  return (
    <section id="preguntas" className="mx-auto max-w-5xl px-4 py-16 md:py-24">
      <h2 className="text-3xl font-extrabold tracking-[-0.02em] md:text-5xl">
        Preguntas frecuentes
      </h2>
      <div className="mt-10 grid gap-10 md:grid-cols-2">
        {GROUPS.map((group) => (
          <div key={group}>
            <h3 className="text-lg font-bold">{group}</h3>
            <div className="mt-3 divide-y border-y">
              {questions
                .filter((item) => item.group === group)
                .map(({ question, answer }) => (
                  <details key={question} className="group">
                    <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 rounded-sm py-3 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&::-webkit-details-marker]:hidden">
                      {question}
                      <ChevronDownIcon
                        aria-hidden="true"
                        className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                      />
                    </summary>
                    <p className="pb-4 text-muted-foreground">{answer}</p>
                  </details>
                ))}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
