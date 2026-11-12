import Link from "next/link";

import { SITE } from "~/lib/site";

const QUESTIONS = [
  {
    question: "¿Mi cliente necesita una cuenta?",
    answer:
      "No necesita crear una cuenta. Entra a tu link, elige el servicio y un horario libre, y deja sus datos para reservar.",
  },
  {
    question: "¿Qué pasa si cambio de barbería?",
    answer:
      "Actualizás la dirección donde atendés y seguís compartiendo el mismo link. Tu agenda y tus clientes siguen con vos, no con la barbería.",
  },
  {
    question: "¿Cómo funcionan los recordatorios?",
    answer:
      "El día anterior, tu cliente puede recibir un aviso push en el celular si activó las notificaciones. También podés mandarle el recordatorio con un toque desde tu WhatsApp: el mensaje lo enviás vos, no se manda automáticamente por WhatsApp.",
  },
  {
    question: "¿Puedo bloquear horarios?",
    answer:
      "Sí. Bloqueás el tiempo que necesitás desde tu agenda para que no se pueda reservar. También definís tus días y horarios de atención.",
  },
  {
    question: "¿Mis clientes pueden cancelar o cambiar el turno?",
    answer:
      "Sí, desde el link de su reserva, sin escribirte. Vos elegís hasta cuántas horas antes pueden hacerlo, y te llega el aviso.",
  },
  {
    question: "¿Cuánto cuesta?",
    answer: `ARS ${SITE.monthlyPrice} por mes por barbero. Hay un solo plan, con todo lo que ves en la sección de precios. Precio fundador: ${SITE.founder.discountPercent}% de descuento sobre el precio de lista para los primeros ${SITE.founder.spots} barberos, mientras sigas suscripto.`,
  },
  {
    question: "¿Los datos de mis clientes son privados?",
    answer: (
      <>
        Cada barbero ve solamente los datos de sus propios clientes. No vendemos
        datos ni los usamos para publicidad. Podés consultar cómo los cuidamos y
        cómo pedir acceso, corrección o eliminación en la{" "}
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

export function Faq() {
  return (
    <section id="preguntas" className="mx-auto max-w-5xl px-4 pb-14">
      <h2 className="text-2xl font-bold tracking-tight">
        Preguntas frecuentes
      </h2>
      <div className="mt-6 divide-y rounded-sheet border px-5">
        {QUESTIONS.map(({ question, answer }) => (
          <details key={question} className="py-4">
            <summary className="cursor-pointer rounded-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary">
              {question}
            </summary>
            <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
              {answer}
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}
