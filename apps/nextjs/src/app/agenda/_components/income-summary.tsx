import { formatPrice } from "~/lib/service-format";

export interface IncomeSummaryValue {
  clients: number;
  expected: number;
  collected: number;
}

/** Expected clients, expected and collected income of a day, a week or a month. */
export function IncomeSummary(props: {
  /** Accessible name of the region ("Resumen del día"). */
  label: string;
  /** Visible caption, when the screen does not already say the period. */
  title?: string;
  summary: IncomeSummaryValue;
}) {
  const items = [
    { label: "Clientes", value: String(props.summary.clients) },
    { label: "Esperado", value: formatPrice(props.summary.expected) },
    { label: "Cobrado", value: formatPrice(props.summary.collected) },
  ];
  return (
    <section aria-label={props.label} className="rounded-xl border p-3">
      {props.title && (
        <p className="mb-1 text-xs font-semibold text-muted-foreground">
          {props.title}
        </p>
      )}
      <dl className="grid grid-cols-3 gap-2 text-center">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="text-xs text-muted-foreground">{item.label}</dt>
            <dd className="text-base font-semibold tabular-nums">
              {item.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
