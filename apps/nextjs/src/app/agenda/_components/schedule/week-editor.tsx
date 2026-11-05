import {
  CopyIcon,
  MagicWandIcon,
  PlusIcon,
  TrashIcon,
} from "@radix-ui/react-icons";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";

import type { TimeRange, Week, WeekProblem } from "~/lib/schedule-week";
import {
  copyMondayToWeekdays,
  DAYS,
  suggestedWeek,
  toMinutes,
  toTime,
} from "~/lib/schedule-week";

const DEFAULT_RANGE: TimeRange = { start: "09:00", end: "18:00" };

// New range right after the last one, 4 h long (e.g. 09-13 then 13-17).
const nextRange = (ranges: readonly TimeRange[]): TimeRange => {
  const last = ranges[ranges.length - 1];
  if (!last) return DEFAULT_RANGE;
  const start = toMinutes(last.end) ?? 780;
  return {
    start: toTime(Math.min(start, 1439)),
    end: toTime(Math.min(start + 240, 1439)),
  };
};

/** Controlled weekly editor: the container owns the draft and the mutation. */
export function WeekEditor(props: {
  week: Week;
  problems: readonly WeekProblem[];
  dirty: boolean;
  isPending: boolean;
  onChange: (week: Week) => void;
  onSave: () => void;
}) {
  const { week } = props;
  const setDay = (dayOfWeek: number, ranges: TimeRange[]) =>
    props.onChange({ ...week, [dayOfWeek]: ranges });
  const anyOpen = DAYS.some((d) => (week[d.dayOfWeek] ?? []).length > 0);
  const canSave =
    props.dirty && props.problems.length === 0 && !props.isPending;

  return (
    <section
      aria-labelledby="week-title"
      className="space-y-4 rounded-xl border bg-card p-4 shadow-sm"
    >
      <div className="space-y-1">
        <h2 id="week-title" className="font-semibold">
          Horario semanal
        </h2>
        <p className="text-sm text-muted-foreground">
          Los días y horarios en los que atendés. Tus clientes solo reservan
          dentro de estos rangos.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {!anyOpen && (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => props.onChange(suggestedWeek())}
          >
            <MagicWandIcon aria-hidden />
            Usar horario sugerido: lun a sáb 09:00–13:00 y 16:00–20:00
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => props.onChange(copyMondayToWeekdays(week))}
        >
          <CopyIcon aria-hidden />
          Copiar el lunes a martes–viernes
        </Button>
      </div>

      <ul className="divide-y">
        {DAYS.map(({ dayOfWeek, label }) => {
          const ranges = week[dayOfWeek] ?? [];
          const open = ranges.length > 0;
          const bad = props.problems.filter((p) => p.dayOfWeek === dayOfWeek);
          return (
            <li key={dayOfWeek} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={open}
                  aria-label={label}
                  onClick={() =>
                    setDay(dayOfWeek, open ? [] : [{ ...DEFAULT_RANGE }])
                  }
                  className={cn(
                    "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    open ? "bg-primary" : "bg-input",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "inline-block size-5 rounded-full bg-background shadow transition-transform",
                      open ? "translate-x-5" : "translate-x-0.5",
                    )}
                  />
                </button>
              </div>

              {!open && (
                <p className="text-sm text-muted-foreground">Cerrado</p>
              )}

              {ranges.map((range, index) => {
                const invalid = bad.some(
                  (p) => p.index === index || p.index === null,
                );
                const n = index + 1;
                const edit = (patch: Partial<TimeRange>) =>
                  setDay(
                    dayOfWeek,
                    ranges.map((r, i) =>
                      i === index ? { ...r, ...patch } : r,
                    ),
                  );
                return (
                  <div key={index} className="flex items-center gap-2">
                    <Input
                      type="time"
                      step={900}
                      value={range.start}
                      aria-label={`${label}: inicio del horario ${n}`}
                      aria-invalid={invalid}
                      onChange={(e) => edit({ start: e.target.value })}
                      className="w-28 aria-[invalid=true]:border-destructive"
                    />
                    <span aria-hidden>–</span>
                    <Input
                      type="time"
                      step={900}
                      value={range.end}
                      aria-label={`${label}: fin del horario ${n}`}
                      aria-invalid={invalid}
                      onChange={(e) => edit({ end: e.target.value })}
                      className="w-28 aria-[invalid=true]:border-destructive"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Quitar horario ${n} del ${label}`}
                      onClick={() =>
                        setDay(
                          dayOfWeek,
                          ranges.filter((_, i) => i !== index),
                        )
                      }
                    >
                      <TrashIcon aria-hidden />
                    </Button>
                  </div>
                );
              })}

              {open && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Agregar horario al ${label}`}
                  onClick={() =>
                    setDay(dayOfWeek, [...ranges, nextRange(ranges)])
                  }
                >
                  <PlusIcon aria-hidden />
                  Agregar horario
                </Button>
              )}
            </li>
          );
        })}
      </ul>

      {props.problems.length > 0 && (
        <ul role="alert" className="space-y-1 text-sm text-destructive">
          {props.problems.map((p, i) => (
            <li key={i}>{p.message}</li>
          ))}
        </ul>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {props.dirty ? "Tenés cambios sin guardar" : ""}
        </p>
        <Button type="button" disabled={!canSave} onClick={props.onSave}>
          {props.isPending ? "Guardando..." : "Guardar horarios"}
        </Button>
      </div>
    </section>
  );
}
