import type { RouterOutputs } from "@acme/api";

export type CopilotResult = RouterOutputs["booking"]["askSchedule"];

const bookingLabel = (kind: string, serviceName: string | null) => {
  if (kind === "block") return "Bloqueo";
  const name = serviceName?.trim();
  if (name) return name;
  return "Turno";
};

export function CopilotAnswer(props: {
  pending: boolean;
  failed: boolean;
  result?: CopilotResult;
}) {
  const { result } = props;
  if (props.pending) return <p>Consultando la agenda…</p>;
  if (props.failed)
    return (
      <p>No se pudo consultar el asistente. La agenda sigue disponible.</p>
    );
  if (!result) return null;
  if (result.kind === "clarify")
    return <p>Indica una sola fecha. Por ejemplo: «mañana».</p>;

  const time = new Intl.DateTimeFormat("es-AR", {
    timeZone: result.timezone,
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <>
      <p className="font-medium">Agenda del {result.date}</p>
      {result.bookings.length === 0 ? (
        <p>No hay turnos ni bloqueos para esa fecha.</p>
      ) : (
        <ul>
          {result.bookings.map((booking, index) => (
            <li key={`${booking.startsAt.toISOString()}-${index}`}>
              {time.format(booking.startsAt)}–{time.format(booking.endsAt)} ·{" "}
              {bookingLabel(booking.kind, booking.serviceName)}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
