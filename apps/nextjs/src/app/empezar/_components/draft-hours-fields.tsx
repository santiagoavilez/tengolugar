import { Input } from "@acme/ui/input";

import type { TimeRange } from "~/lib/schedule-week";
import { Field } from "~/app/agenda/_components/onboarding/field";
import { DAYS } from "~/lib/schedule-week";

export function DraftHoursFields({
  days,
  range,
  onDaysChange,
  onRangeChange,
}: {
  days: number[];
  range: TimeRange;
  onDaysChange: (days: number[]) => void;
  onRangeChange: (range: TimeRange) => void;
}) {
  return (
    <>
      <fieldset className="flex flex-col gap-1">
        <legend className="text-sm font-medium">Días de atención</legend>
        <div className="flex flex-wrap gap-x-4">
          {DAYS.map(({ dayOfWeek, label }) => (
            <label
              key={dayOfWeek}
              className="inline-flex min-h-11 items-center gap-2"
            >
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={days.includes(dayOfWeek)}
                onChange={(event) =>
                  onDaysChange(
                    event.target.checked
                      ? [...days, dayOfWeek]
                      : days.filter((day) => day !== dayOfWeek),
                  )
                }
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Desde" id="draft-hours-start">
          <Input
            id="draft-hours-start"
            type="time"
            value={range.start}
            onChange={(event) =>
              onRangeChange({ ...range, start: event.target.value })
            }
          />
        </Field>
        <Field label="Hasta" id="draft-hours-end">
          <Input
            id="draft-hours-end"
            type="time"
            value={range.end}
            onChange={(event) =>
              onRangeChange({ ...range, end: event.target.value })
            }
          />
        </Field>
      </div>
    </>
  );
}
