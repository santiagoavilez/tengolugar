import { formatPrice } from "~/lib/service-format";

interface Bucket {
  total: number;
  noShow: number;
  rate: number | null;
}

export interface AttendanceStats {
  leadHours: number;
  noShow: number;
  lostAmount: number;
  unmarked: number;
  underLead: Bucket;
  overLead: Bucket;
}

/** First day of the month of `date` and of the next one, "YYYY-MM-DD". */
export const monthRange = (date: string) => {
  const [y = 0, m = 1] = date.split("-").map(Number);
  const first = (year: number, month: number) =>
    new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10);
  return { from: first(y, m), to: first(y, m + 1) };
};

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

const bucketLine = (b: Bucket) =>
  b.rate === null
    ? "sin datos"
    : `${b.noShow} de ${b.total} no vinieron (${Math.round(b.rate * 100)}%)`;

/** "Este mes: X ausentes = $Y perdidos", split by how early they booked. */
export function AttendanceCard(props: { stats: AttendanceStats }) {
  const { stats } = props;
  return (
    <section
      aria-label="Ausentes del mes"
      className="space-y-2 rounded-xl border p-4 text-sm"
    >
      <p className="font-semibold">
        Este mes: {plural(stats.noShow, "ausente", "ausentes")} ={" "}
        {formatPrice(stats.lostAmount)} perdidos
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">
          Reservaron con menos de {stats.leadHours} h
        </dt>
        <dd>{bucketLine(stats.underLead)}</dd>
        <dt className="text-muted-foreground">Con {stats.leadHours} h o más</dt>
        <dd>{bucketLine(stats.overLead)}</dd>
      </dl>
      {stats.unmarked > 0 && (
        <p className="text-muted-foreground">
          Te falta marcar la asistencia de{" "}
          {plural(stats.unmarked, "turno", "turnos")}.
        </p>
      )}
    </section>
  );
}
