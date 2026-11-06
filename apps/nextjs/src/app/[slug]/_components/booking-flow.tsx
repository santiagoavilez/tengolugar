"use client";

import type { ReactNode } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import type { RouterOutputs } from "@acme/api";

import type { ClientValues } from "./client-form";
import { bookingDays, groupSlots } from "~/lib/public-booking-days";
import { bookingMessage, bookingWhen } from "~/lib/public-booking-links";
import { useTRPC } from "~/trpc/react";
import { ClientForm } from "./client-form";
import { Confirmation } from "./confirmation";
import { DayPicker, ServicePicker, SlotGrid } from "./pickers";

type Profile = RouterOutputs["publicBooking"]["profile"];

const DAYS_SHOWN = 14;
// Codes whose message the server wrote for the client; anything else is generic.
const FRIENDLY = ["CONFLICT", "BAD_REQUEST", "NOT_FOUND"];
const GENERIC = "No pudimos reservar el turno. Probá de nuevo en un rato.";

interface Booked {
  accessToken: string;
  startsAt: Date;
  endsAt: Date;
  serviceName: string;
  clientName: string;
}

const errorMessage = (error: {
  message: string;
  data?: { code?: string; zodError?: unknown } | null;
}) =>
  error.data?.code && FRIENDLY.includes(error.data.code) && !error.data.zodError
    ? error.message
    : GENERIC;

function Step(props: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{props.title}</h2>
      {props.children}
    </section>
  );
}

/**
 * The public booking flow: service -> day -> time -> name + WhatsApp -> done.
 * `today` comes from the server (account zone) so the first render matches
 * what the server rendered; every time shown is in the barber's zone.
 */
export function BookingFlow(props: { profile: Profile; today: string }) {
  const { profile } = props;
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [serviceId, setServiceId] = useState<string | null>(
    profile.services.length === 1 ? (profile.services[0]?.id ?? null) : null,
  );
  const [date, setDate] = useState(props.today);
  const [slot, setSlot] = useState<{ startsAt: Date; endsAt: Date } | null>(
    null,
  );
  const [error, setError] = useState<string>();
  const [booked, setBooked] = useState<Booked | null>(null);
  const formRef = useRef<HTMLDivElement>(null);

  const days = useMemo(
    () => bookingDays(props.today, DAYS_SHOWN),
    [props.today],
  );
  const service = profile.services.find((s) => s.id === serviceId);

  const slots = useQuery({
    ...trpc.publicBooking.slots.queryOptions(
      serviceId ? { slug: profile.slug, serviceId, date } : skipToken,
    ),
    // Availability changes under us (other clients, the barber): never serve a stale grid.
    staleTime: 0,
  });
  const groups = useMemo(
    () => groupSlots(slots.data?.slots ?? [], profile.timezone),
    [slots.data, profile.timezone],
  );

  const create = useMutation(
    trpc.publicBooking.create.mutationOptions({
      onSuccess: (result, variables) => {
        setBooked({ ...result, clientName: variables.clientName });
      },
      onError: (e) => {
        setError(errorMessage(e));
        if (e.data?.code !== "CONFLICT") return;
        // Taken meanwhile: pick again from a fresh grid.
        setSlot(null);
        void queryClient.invalidateQueries(
          trpc.publicBooking.slots.pathFilter(),
        );
      },
    }),
  );

  useEffect(() => {
    if (slot) formRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [slot]);

  const reset = () => {
    setBooked(null);
    setSlot(null);
    setError(undefined);
    void queryClient.invalidateQueries(trpc.publicBooking.slots.pathFilter());
  };

  if (booked) {
    return (
      <Confirmation
        clientName={booked.clientName}
        barberName={profile.name}
        barberWhatsapp={profile.whatsapp}
        serviceName={booked.serviceName}
        when={bookingWhen(booked.startsAt, booked.endsAt, profile.timezone)}
        place={
          [profile.locationName, profile.locationAddress]
            .filter(Boolean)
            .join(" · ") || null
        }
        message={bookingMessage({
          barberName: profile.name,
          clientName: booked.clientName,
          serviceName: booked.serviceName,
          startsAt: booked.startsAt,
          timeZone: profile.timezone,
        })}
        token={booked.accessToken}
        onBookAnother={reset}
      />
    );
  }

  if (profile.services.length === 0)
    return (
      <p className="rounded-xl border border-dashed px-4 py-6 text-center text-muted-foreground">
        Este barbero todavía no cargó sus servicios. Escribile por WhatsApp para
        sacar turno.
      </p>
    );

  const submit = (values: ClientValues) => {
    if (!service || !slot) return;
    setError(undefined);
    create.mutate({
      slug: profile.slug,
      serviceId: service.id,
      startsAt: slot.startsAt,
      clientName: values.clientName,
      clientPhone: values.clientPhone,
    });
  };

  return (
    <div className="space-y-6">
      <Step title="1. Elegí el servicio">
        <ServicePicker
          services={profile.services}
          selectedId={serviceId}
          onSelect={(id) => {
            setServiceId(id);
            setSlot(null);
            setError(undefined);
          }}
        />
      </Step>

      {service && (
        <>
          <Step title="2. Elegí el día">
            <DayPicker
              days={days}
              selected={date}
              onSelect={(next) => {
                setDate(next);
                setSlot(null);
                setError(undefined);
              }}
            />
          </Step>

          <Step title="3. Elegí la hora">
            {error && !slot && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <SlotGrid
              groups={groups}
              selected={slot?.startsAt ?? null}
              isLoading={slots.isPending}
              isError={slots.isError}
              onSelect={(startsAt) => {
                setError(undefined);
                setSlot(
                  slots.data?.slots.find(
                    (s) => s.startsAt.getTime() === startsAt.getTime(),
                  ) ?? null,
                );
              }}
            />
          </Step>
        </>
      )}

      {service && slot && (
        <div ref={formRef}>
          <Step title="4. Tus datos">
            <ClientForm
              summary={`${service.name} · ${bookingWhen(slot.startsAt, slot.endsAt, profile.timezone)}`}
              onSubmit={submit}
              isPending={create.isPending}
              error={error}
            />
          </Step>
        </div>
      )}
    </div>
  );
}
