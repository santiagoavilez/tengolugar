"use client";

import { useState } from "react";

import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@acme/ui/sheet";

import type { ExceptionKind, ExceptionValue } from "~/lib/schedule-exceptions";
import { buildException } from "~/lib/schedule-exceptions";
import { Field } from "../onboarding/field";

const KINDS: { kind: ExceptionKind; label: string }[] = [
  { kind: "day_off", label: "Día libre" },
  { kind: "vacation", label: "Vacaciones" },
  { kind: "break", label: "Pausa" },
];

/** Add one exception. The form remounts on every open. */
export function ExceptionFormDialog(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  timeZone: string;
  /** "YYYY-MM-DD" today in the account zone: earliest selectable date. */
  today: string;
  isPending: boolean;
  onSubmit: (value: ExceptionValue) => void;
}) {
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent className="gap-4 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="space-y-1 pr-12 pt-2">
          <SheetTitle>Agregar día libre o vacaciones</SheetTitle>
          <SheetDescription>
            En ese tiempo tus clientes no van a poder reservar.
          </SheetDescription>
        </div>
        <ExceptionForm {...props} onCancel={() => props.onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}

function ExceptionForm(props: {
  timeZone: string;
  today: string;
  isPending: boolean;
  onSubmit: (value: ExceptionValue) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<ExceptionKind>("day_off");
  const [date, setDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [startTime, setStartTime] = useState("13:00");
  const [endTime, setEndTime] = useState("14:00");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();

  const submit = () => {
    const result = buildException(
      { kind, date, endDate, startTime, endTime, note },
      props.timeZone,
    );
    if (!result.ok) return setError(result.error);
    setError(undefined);
    props.onSubmit(result.value);
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="space-y-5"
    >
      <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo">
        {KINDS.map((k) => (
          <Button
            key={k.kind}
            type="button"
            size="sm"
            variant={kind === k.kind ? "default" : "outline"}
            aria-pressed={kind === k.kind}
            onClick={() => setKind(k.kind)}
          >
            {k.label}
          </Button>
        ))}
      </div>

      <Field
        label={kind === "vacation" ? "Desde" : "Fecha"}
        id="exception-date"
      >
        <Input
          id="exception-date"
          type="date"
          min={props.today}
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </Field>

      {kind === "vacation" && (
        <Field label="Hasta (inclusive)" id="exception-end-date">
          <Input
            id="exception-end-date"
            type="date"
            min={date || props.today}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </Field>
      )}

      {kind === "break" && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Desde las" id="exception-start-time">
            <Input
              id="exception-start-time"
              type="time"
              step={900}
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
          </Field>
          <Field label="Hasta las" id="exception-end-time">
            <Input
              id="exception-end-time"
              type="time"
              step={900}
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </Field>
        </div>
      )}

      <Field label="Nota (opcional)" id="exception-note">
        <Input
          id="exception-note"
          maxLength={1000}
          placeholder="Trámite, viaje…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={props.onCancel}>
          Cancelar
        </Button>
        <Button type="submit" disabled={props.isPending}>
          {props.isPending ? "Guardando..." : "Agregar"}
        </Button>
      </div>
    </form>
  );
}
