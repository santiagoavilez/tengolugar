"use client";

import { useState } from "react";
import Link from "next/link";
import { ExclamationTriangleIcon } from "@radix-ui/react-icons";

import { cn } from "@acme/ui";
import { Button } from "@acme/ui/button";
import { Input } from "@acme/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@acme/ui/sheet";

import type { BookableService } from "./types";
import type { BlockChoice, Span } from "~/lib/agenda-day";
import {
  BLOCK_CHOICES,
  blockEnd,
  dayBounds,
  isOutsideOpenHours,
} from "~/lib/agenda-day";
import { timeOf, zonedInstant } from "~/lib/schedule-exceptions";
import { toMinutes } from "~/lib/schedule-week";
import { formatDuration } from "~/lib/service-format";
import { Field } from "../onboarding/field";

const MS_PER_MIN = 60_000;

export interface AppointmentValue {
  serviceId: string;
  startsAt: Date;
  clientName: string;
  clientPhone?: string;
}
export interface BlockValue {
  startsAt: Date;
  endsAt: Date;
  note?: string;
}

interface CreateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The tapped slot; the start time can still be edited. */
  start: Date | null;
  date: string;
  timeZone: string;
  stepMin: number;
  services: BookableService[];
  openRanges: Span[];
  isPending: boolean;
  /** Server error (e.g. the slot is taken), shown inline. */
  error?: string;
  onSubmitAppointment: (value: AppointmentValue) => void;
  onSubmitBlock: (value: BlockValue) => void;
  /** The tab changed: drop the server error that belonged to the other one. */
  onClearError: () => void;
}

/** Enter an appointment that arrived by WhatsApp, or block time. Remounts per tap. */
export function CreateDialog(props: CreateDialogProps) {
  return (
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent className="gap-4 overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <div className="space-y-1 pr-12 pt-2">
          <SheetTitle>Agregar a tu agenda</SheetTitle>
          <SheetDescription>
            Cargá un turno que ya tenés o bloqueá un rato.
          </SheetDescription>
        </div>
        {props.start && (
          <CreateForm
            key={props.start.toISOString()}
            {...props}
            start={props.start}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

type Tab = "appointment" | "block";

function CreateForm(props: CreateDialogProps & { start: Date }) {
  const [tab, setTab] = useState<Tab>("appointment");
  const [serviceId, setServiceId] = useState(props.services[0]?.id ?? "");
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [time, setTime] = useState(timeOf(props.start, props.timeZone));
  const [choice, setChoice] = useState<BlockChoice>("30");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string>();

  const service = props.services.find((s) => s.id === serviceId);
  const startsAt =
    toMinutes(time) !== null
      ? zonedInstant(props.date, time, props.timeZone)
      : null;
  const { end: dayEnd } = dayBounds(props.date, props.timeZone);
  const endsAt =
    startsAt &&
    (tab === "block"
      ? blockEnd(startsAt, choice, dayEnd)
      : new Date(
          startsAt.getTime() +
            (service?.durationMin ?? props.stepMin) * MS_PER_MIN,
        ));
  const outside =
    startsAt && endsAt
      ? isOutsideOpenHours({ startsAt, endsAt }, props.openRanges)
      : false;
  const error = problem ?? props.error;

  const submit = () => {
    if (!startsAt) {
      setProblem("Elegí una hora válida");
      return;
    }
    if (tab === "block") {
      setProblem(undefined);
      props.onSubmitBlock({
        startsAt,
        endsAt: blockEnd(startsAt, choice, dayEnd),
        note: note.trim() || undefined,
      });
      return;
    }
    if (!service) {
      setProblem("Elegí un servicio");
      return;
    }
    if (!clientName.trim()) {
      setProblem("Ingresá el nombre del cliente");
      return;
    }
    setProblem(undefined);
    props.onSubmitAppointment({
      serviceId: service.id,
      startsAt,
      clientName: clientName.trim(),
      clientPhone: clientPhone.trim() || undefined,
    });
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
      <div
        role="tablist"
        aria-label="Qué querés agregar"
        className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1"
      >
        {(
          [
            ["appointment", "Cargar turno"],
            ["block", "Bloquear"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => {
              if (tab === id) return;
              setTab(id);
              setProblem(undefined);
              props.onClearError();
            }}
            className={cn(
              "h-9 rounded-md text-sm font-medium transition-colors",
              tab === id
                ? "bg-background shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <Field label="Hora de inicio" id="booking-time">
        <Input
          id="booking-time"
          type="time"
          step={props.stepMin * 60}
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
      </Field>

      {tab === "appointment" ? (
        <>
          {props.services.length === 0 ? (
            <p className="rounded-lg border border-dashed p-3 text-sm text-muted-foreground">
              Para cargar un turno necesitás al menos un servicio activo.{" "}
              <Link
                href="/agenda/servicios"
                className="font-medium text-foreground underline"
              >
                Crear un servicio
              </Link>
              . Igual podés bloquear horarios.
            </p>
          ) : (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Servicio</legend>
              <div role="radiogroup" className="grid gap-2">
                {props.services.map((s) => (
                  <label
                    key={s.id}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                      serviceId === s.id && "border-primary bg-primary/5",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="service"
                        value={s.id}
                        checked={serviceId === s.id}
                        onChange={() => setServiceId(s.id)}
                        className="accent-primary"
                      />
                      {s.name}
                    </span>
                    <span className="text-muted-foreground">
                      {formatDuration(s.durationMin)}
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          <Field label="Nombre del cliente" id="booking-client">
            <Input
              id="booking-client"
              maxLength={255}
              autoComplete="off"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
            />
          </Field>
          <Field label="WhatsApp (opcional)" id="booking-phone">
            <Input
              id="booking-phone"
              type="tel"
              inputMode="tel"
              maxLength={50}
              value={clientPhone}
              onChange={(e) => setClientPhone(e.target.value)}
            />
          </Field>
        </>
      ) : (
        <>
          <div className="space-y-2">
            <p className="text-sm font-medium">Duración</p>
            <div
              className="flex flex-wrap gap-2"
              role="group"
              aria-label="Duración"
            >
              {BLOCK_CHOICES.map((c) => (
                <Button
                  key={c.id}
                  type="button"
                  size="sm"
                  variant={choice === c.id ? "default" : "outline"}
                  aria-pressed={choice === c.id}
                  onClick={() => setChoice(c.id)}
                >
                  {c.label}
                </Button>
              ))}
            </div>
          </div>
          <Field label="Nota (opcional)" id="block-note">
            <Input
              id="block-note"
              maxLength={500}
              placeholder="Trámite, almuerzo…"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
        </>
      )}

      {outside && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-300">
          <ExclamationTriangleIcon className="mt-0.5 size-4 shrink-0" />
          Este horario está fuera de tu horario de atención. Podés cargarlo
          igual.
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={() => props.onOpenChange(false)}
        >
          Cancelar
        </Button>
        <Button type="submit" disabled={props.isPending}>
          {props.isPending
            ? "Guardando..."
            : tab === "block"
              ? "Bloquear horario"
              : "Guardar turno"}
        </Button>
      </div>
    </form>
  );
}
