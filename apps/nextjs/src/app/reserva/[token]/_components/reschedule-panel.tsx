import { Button } from "@acme/ui/button";

import type { BookingDay, SlotGroup } from "~/lib/public-booking-days";
import { DayPicker, SlotGrid } from "~/app/[slug]/_components/pickers";

/** Pick a new day and time for the same service; the container owns the data. */
export function ReschedulePanel(props: {
  days: BookingDay[];
  date: string;
  groups: SlotGroup[];
  selected: Date | null;
  selectedLabel?: string;
  isLoading: boolean;
  isError: boolean;
  isSaving: boolean;
  onDate: (date: string) => void;
  onSlot: (startsAt: Date) => void;
  onConfirm: () => void;
  onBack: () => void;
}) {
  return (
    <section
      aria-label="Reprogramar turno"
      className="space-y-5 rounded-xl border p-4"
    >
      <p className="font-medium">Elegí el nuevo día y horario</p>
      <DayPicker
        days={props.days}
        selected={props.date}
        onSelect={props.onDate}
      />
      <SlotGrid
        groups={props.groups}
        selected={props.selected}
        isLoading={props.isLoading}
        isError={props.isError}
        onSelect={props.onSlot}
      />
      <div className="flex gap-2">
        <Button
          className="flex-1"
          disabled={!props.selected || props.isSaving}
          onClick={props.onConfirm}
        >
          {props.isSaving
            ? "Guardando…"
            : `Confirmar cambio${props.selectedLabel ? ` · ${props.selectedLabel}` : ""}`}
        </Button>
        <Button
          variant="outline"
          className="flex-1"
          disabled={props.isSaving}
          onClick={props.onBack}
        >
          Volver
        </Button>
      </div>
    </section>
  );
}
