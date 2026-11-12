const SLOTS = [
  { time: "10:00", name: "Lucas", service: "Corte y barba" },
  { time: "10:45", name: "Mati", service: "Corte" },
  { time: "11:30", name: null, service: null },
  { time: "12:00", name: "Joaco", service: "Corte y perfilado" },
];

export function AgendaPreview() {
  return (
    <div className="p-1">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Hoy
      </p>
      <p className="text-lg font-bold">Jueves 14</p>
      <ul className="mt-4 flex flex-col gap-2">
        {SLOTS.map((slot) => (
          <li key={slot.time} className="flex items-center gap-2">
            <span className="w-10 shrink-0 text-sm tabular-nums text-muted-foreground">
              {slot.time}
            </span>
            {slot.name ? (
              <span className="min-w-0 flex-1 rounded-md bg-primary px-3 py-2 text-sm text-primary-foreground">
                <span className="font-semibold">{slot.name}</span> ·{" "}
                {slot.service}
              </span>
            ) : (
              <span className="min-w-0 flex-1 rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
                Libre
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
