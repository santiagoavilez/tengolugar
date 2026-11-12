const SERVICES = [
  { name: "Corte", duration: "30 min", price: "$ 8.000" },
  { name: "Corte y barba", duration: "45 min", price: "$ 12.000" },
];

export function BookingPreview() {
  return (
    <div className="p-1">
      <p className="text-xs font-semibold uppercase tracking-wide text-primary">
        Tu próximo corte
      </p>
      <p className="mt-1 text-lg font-bold">Nico · Barbero</p>
      <p className="mt-4 text-sm font-semibold">Elegí tu servicio</p>
      <ul className="mt-2 flex flex-col gap-2">
        {SERVICES.map((service) => (
          <li key={service.name} className="rounded-lg border p-3 text-sm">
            <p className="font-semibold">{service.name}</p>
            <p className="mt-1 flex flex-wrap justify-between gap-2 text-muted-foreground">
              <span>{service.duration}</span>
              <span>{service.price}</span>
            </p>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm font-semibold">Horarios libres · Jueves 14</p>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center text-sm">
        {["11:30", "14:00", "16:30"].map((time) => (
          <span
            key={time}
            className="rounded-md bg-secondary py-2 text-primary"
          >
            {time}
          </span>
        ))}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Sin crear una cuenta.
      </p>
    </div>
  );
}
