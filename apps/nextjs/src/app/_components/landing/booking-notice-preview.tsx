import { BellIcon } from "@radix-ui/react-icons";

export function BookingNoticePreview() {
  return (
    <div className="flex min-h-64 flex-col justify-center gap-4 p-1">
      <p className="text-center text-3xl font-semibold tabular-nums">09:41</p>
      <div className="rounded-sheet border bg-secondary p-4">
        <div className="flex items-center gap-2 text-primary">
          <BellIcon className="size-4" />
          <p className="text-sm font-semibold">Nueva reserva</p>
        </div>
        <p className="mt-3 font-semibold">Lucas reservó un turno</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Corte y barba · Jueves 14, 10:00
        </p>
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Tu agenda ya tiene el turno.
      </p>
    </div>
  );
}
