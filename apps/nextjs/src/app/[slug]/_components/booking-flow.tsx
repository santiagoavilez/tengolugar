"use client";

import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import type { RouterOutputs } from "@acme/api";
import { Button } from "@acme/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@acme/ui/sheet";

import type { ClientValues } from "./client-form";
import { bookingDays, groupSlots } from "~/lib/public-booking-days";
import { bookingMessage, bookingWhen } from "~/lib/public-booking-links";
import { timeOf } from "~/lib/schedule-exceptions";
import { formatDuration } from "~/lib/service-format";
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
      <h2 className="text-lg font-bold">{props.title}</h2>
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
  // The sheet holds day + time ("when"), then the client's details.
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState(false);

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
        setOpen(false);
      },
      onError: (e) => {
        setError(errorMessage(e));
        if (e.data?.code !== "CONFLICT") return;
        // Taken meanwhile: pick again from a fresh grid.
        setSlot(null);
        setDetails(false);
        void queryClient.invalidateQueries(
          trpc.publicBooking.slots.pathFilter(),
        );
      },
    }),
  );

  const reset = () => {
    setBooked(null);
    setSlot(null);
    setDetails(false);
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
      <p className="rounded-2xl bg-secondary px-4 py-6 text-center text-muted-foreground">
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

  const day = days.find((d) => d.date === date);
  // From the slot itself: a refetch may drop it from the grid meanwhile.
  const time = slot ? timeOf(slot.startsAt, profile.timezone) : "";

  return (
    <>
      <Step title="Elegí el servicio">
        <ServicePicker
          services={profile.services}
          selectedId={serviceId}
          onSelect={(id) => {
            if (id !== serviceId) {
              setServiceId(id);
              setSlot(null);
            }
            setDetails(false);
            setError(undefined);
            setOpen(true);
          }}
        />
      </Step>

      <Sheet open={open} onOpenChange={setOpen}>
        {service && (
          <SheetContent>
            <div className="space-y-1 px-5 pb-3 pr-16 pt-3">
              <SheetTitle>
                {details ? "Tus datos" : "¿Cuándo venís?"}
              </SheetTitle>
              <SheetDescription>
                {service.name} · {formatDuration(service.durationMin)} con{" "}
                {profile.name}
              </SheetDescription>
            </div>

            {/* Always mounted (just hidden) so changing the day or time, or a
                taken slot, keeps what was typed. */}
            <div
              hidden={!(details && slot)}
              className="overflow-y-auto px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2"
            >
              <ClientForm
                summary={
                  slot
                    ? `${service.name} · ${bookingWhen(slot.startsAt, slot.endsAt, profile.timezone)}`
                    : ""
                }
                onSubmit={submit}
                isPending={create.isPending}
                // Without a slot the times view shows the error instead.
                error={slot ? error : undefined}
              />
              <Button
                variant="ghost"
                className="mt-2 h-12 w-full rounded-xl font-semibold"
                onClick={() => setDetails(false)}
              >
                Cambiar horario
              </Button>
            </div>
            {!(details && slot) && (
              <>
                <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-6 pt-2">
                  <DayPicker
                    days={days}
                    selected={date}
                    onSelect={(next) => {
                      setDate(next);
                      setSlot(null);
                      setError(undefined);
                    }}
                  />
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
                </div>
                {slot && (
                  <div className="border-t px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
                    <Button
                      size="lg"
                      className="h-14 w-full rounded-xl text-base font-bold"
                      onClick={() => setDetails(true)}
                    >
                      Continuar · {day?.label} {time}
                    </Button>
                  </div>
                )}
              </>
            )}
          </SheetContent>
        )}
      </Sheet>
    </>
  );
}
