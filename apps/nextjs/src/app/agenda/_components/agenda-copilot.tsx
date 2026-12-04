"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";

import { Button } from "@acme/ui/button";

import { useTRPC } from "~/trpc/react";

export function AgendaCopilot() {
  const trpc = useTRPC();
  const ask = useMutation(trpc.booking.askSchedule.mutationOptions());
  const [prompt, setPrompt] = useState("");
  const result = ask.data;

  return (
    <section
      aria-label="Asistente de agenda"
      className="space-y-3 rounded-xl border p-3"
    >
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!ask.isPending && prompt.trim())
            ask.mutate({ prompt: prompt.trim() });
        }}
      >
        <label
          htmlFor="agenda-copilot-prompt"
          className="block text-sm font-medium"
        >
          Consulta sobre la agenda
        </label>
        <p id="agenda-copilot-hint" className="text-xs text-muted-foreground">
          Solo para pruebas locales. No ingreses datos personales.
        </p>
        <div className="flex gap-2">
          <input
            id="agenda-copilot-prompt"
            aria-describedby="agenda-copilot-hint"
            className="min-w-0 flex-1 rounded-md border bg-transparent px-2 text-sm"
            placeholder="¿Cómo tengo la agenda mañana?"
            maxLength={160}
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            required
          />
          <Button type="submit" disabled={ask.isPending || !prompt.trim()}>
            Consultar
          </Button>
        </div>
      </form>
      <div aria-live="polite" className="space-y-1 text-sm">
        {ask.isPending ? (
          <p>Consultando la agenda…</p>
        ) : ask.isError ? (
          <p>No se pudo consultar el asistente. La agenda sigue disponible.</p>
        ) : result?.kind === "clarify" ? (
          <p>Indica una sola fecha. Por ejemplo: «mañana».</p>
        ) : result?.kind === "schedule" ? (
          <>
            <p className="font-medium">Agenda del {result.date}</p>
            {result.bookings.length === 0 ? (
              <p>No hay turnos ni bloqueos para esa fecha.</p>
            ) : (
              <ul>
                {result.bookings.map(
                  ({ startsAt, endsAt, kind, serviceName }, index) => {
                    const time = new Intl.DateTimeFormat("es-AR", {
                      timeZone: result.timezone,
                      hour: "2-digit",
                      minute: "2-digit",
                    });
                    const name = serviceName?.trim() ?? "";
                    return (
                      <li key={`${startsAt.toISOString()}-${index}`}>
                        {time.format(startsAt)}–{time.format(endsAt)} ·{" "}
                        {kind === "block"
                          ? "Bloqueo"
                          : name.length > 0
                            ? name
                            : "Turno"}
                      </li>
                    );
                  },
                )}
              </ul>
            )}
          </>
        ) : null}
      </div>
    </section>
  );
}
