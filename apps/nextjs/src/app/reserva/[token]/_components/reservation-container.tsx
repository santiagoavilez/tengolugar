"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@acme/ui/button";
import { Skeleton } from "@acme/ui/skeleton";

import { BookingReminder } from "~/app/_components/booking-reminder";
import { Confirmation } from "~/app/_components/confirmation";
import { DemoStrip } from "~/app/_components/demo-strip";
import { saveBooking } from "~/lib/my-bookings";
import { bookingMessage, bookingWhen } from "~/lib/public-booking-links";
import { useTRPC } from "~/trpc/react";
import { ReservationView } from "./reservation-view";

/**
 * /reserva/{token}: reads and cancels ONE booking, keyed only by its private
 * token. `fresh` (`?nuevo=1`, set by the booking flow) shows the "¡Listo!"
 * confirmation instead, so a reload right after booking keeps it.
 */
export function ReservationContainer(props: {
  token: string;
  fresh?: boolean;
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();

  const query = useQuery({
    ...trpc.publicBooking.get.queryOptions({ token: props.token }),
    // An unknown token will not become known by retrying.
    retry: false,
    staleTime: 0,
  });
  const cancel = useMutation(
    trpc.publicBooking.cancel.mutationOptions({
      onSuccess: async () => {
        setConfirming(false);
        setError(undefined);
        await queryClient.invalidateQueries(
          trpc.publicBooking.get.pathFilter(),
        );
      },
      onError: (e) => {
        setConfirming(false);
        setError(
          e.data?.code === "BAD_REQUEST" || e.data?.code === "TOO_MANY_REQUESTS"
            ? e.message
            : "No pudimos cancelar el turno. Probá de nuevo en un rato.",
        );
        void queryClient.invalidateQueries(trpc.publicBooking.get.pathFilter());
      },
    }),
  );

  // Remember an upcoming booking for "Tus turnos" on the barber's page.
  const slug = query.data?.canCancel ? query.data.professional.slug : null;
  useEffect(() => {
    if (slug) saveBooking({ token: props.token, slug });
  }, [slug, props.token]);

  if (query.isPending) return <Skeleton className="h-64 w-full" />;

  if (query.isError)
    return (
      <div className="space-y-4 text-center">
        <h1 className="text-2xl font-bold">No encontramos este turno</h1>
        <p className="text-muted-foreground">
          {query.error.data?.code === "NOT_FOUND"
            ? "Revisá que el link esté completo."
            : "No pudimos cargarlo. Probá de nuevo en un rato."}
        </p>
        <Button asChild variant="outline">
          <Link href="/">Ir al inicio</Link>
        </Button>
      </div>
    );

  const data = query.data;
  // The demo's bookings keep the demo banner (the way to the panel).
  const banner = data.isDemo && (
    <div className="-mx-4 -mt-10 mb-6">
      <DemoStrip where="public" />
    </div>
  );
  // canCancel is "active and not started yet" (the server has no notice
  // window): if one is added, gate on "upcoming" here instead.
  if (props.fresh && data.canCancel && data.status !== "cancelled") {
    const serviceName = data.service?.name ?? "Turno";
    return (
      <>
        {banner}
        <Confirmation
          clientName={data.clientName ?? ""}
          barberName={data.professional.name}
          barberWhatsapp={data.professional.whatsapp}
          serviceName={serviceName}
          when={bookingWhen(data.startsAt, data.endsAt, data.timezone)}
          place={
            [data.locationName, data.locationAddress]
              .filter(Boolean)
              .join(" · ") || null
          }
          message={bookingMessage({
            barberName: data.professional.name,
            clientName: data.clientName ?? "",
            serviceName,
            startsAt: data.startsAt,
            timeZone: data.timezone,
          })}
          token={props.token}
          bookAnotherHref={`/${data.professional.slug}`}
        />
      </>
    );
  }

  return (
    <>
      {banner}
      <ReservationView
        data={query.data}
        confirmingCancel={confirming}
        isCancelling={cancel.isPending}
        error={error}
        onAskCancel={() => setConfirming(true)}
        onKeep={() => setConfirming(false)}
        onConfirmCancel={() => cancel.mutate({ token: props.token })}
        reminder={<BookingReminder token={props.token} />}
      />
    </>
  );
}
