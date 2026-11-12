"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Card, CardContent } from "@acme/ui/card";
import { toast } from "@acme/ui/toast";

import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";

const OPTIONS = [
  { hours: 0, label: "Hasta que empieza el turno" },
  { hours: 2, label: "2 horas antes" },
  { hours: 6, label: "6 horas antes" },
  { hours: 12, label: "12 horas antes" },
  { hours: 24, label: "24 horas antes" },
  { hours: 48, label: "48 horas antes" },
];

/**
 * How long before a booking the client can still cancel or reschedule it from
 * their link. Saved on change; the barber's own cancel is never limited.
 */
export function CancellationWindowContainer() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const me = useQuery(trpc.account.me.queryOptions());
  const save = useMutation(
    trpc.account.updateSettings.mutationOptions({
      onSuccess: async () => {
        toast.success("Plazo guardado");
        await queryClient.invalidateQueries({
          queryKey: trpc.account.me.queryKey(),
        });
      },
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  if (!me.data) return null;
  const hours = me.data.account.cancellationWindowHours;
  // A value stored outside the list (set some other way) still shows as itself.
  const options = OPTIONS.some((o) => o.hours === hours)
    ? OPTIONS
    : [...OPTIONS, { hours, label: `${hours} horas antes` }];

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <label htmlFor="cancellation-window" className="block font-semibold">
          Plazo para cancelar o reprogramar
        </label>
        <select
          id="cancellation-window"
          className="h-11 w-full rounded-md border bg-background px-3"
          value={String(hours)}
          disabled={save.isPending}
          onChange={(e) =>
            save.mutate({ cancellationWindowHours: Number(e.target.value) })
          }
        >
          {options.map((o) => (
            <option key={o.hours} value={o.hours}>
              {o.label}
            </option>
          ))}
        </select>
        <p className="text-sm text-muted-foreground">
          {hours > 0
            ? `Tus clientes pueden cancelar o reprogramar desde su link hasta ${hours} h antes del turno.`
            : "Tus clientes pueden cancelar o reprogramar desde su link hasta que empieza el turno."}
        </p>
      </CardContent>
    </Card>
  );
}
