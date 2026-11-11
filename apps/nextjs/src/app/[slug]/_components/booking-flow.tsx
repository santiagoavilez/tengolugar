"use client";

import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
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
import { bookingWhen } from "~/lib/public-booking-links";
import { timeOf } from "~/lib/schedule-exceptions";
import { formatDuration } from "~/lib/service-format";
import { useTRPC } from "~/trpc/react";
import { ClientForm } from "./client-form";
import { DayPicker, ServicePicker, SlotGrid } from "./pickers";
import { WaitlistJoin } from "./waitlist-join";

type Profile = RouterOutputs["publicBooking"]["profile"];

const DAYS_SHOWN = 14;
// Codes whose message the server wrote for the client; anything else is generic.
const FRIENDLY = ["CONFLICT", "BAD_REQUEST", "NOT_FOUND", "TOO_MANY_REQUESTS"];
const GENERIC = "No pudimos reservar el turno. Probá de nuevo en un rato.";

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
export function BookingFlow(props: {
  profile: Profile;
  today: string;
  /** A freed slot from a waitlist notice (`?fecha=&hora=`): opened on that day and time. */
  preselect?: { date: string; time: string } | null;
}) {
  const { profile } = props;
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();

  const [serviceId, setServiceId] = useState<string | null>(
    profile.services.length === 1 ? (profile.services[0]?.id ?? null) : null,
  );
  const days = useMemo(
    () => bookingDays(props.today, DAYS_SHOWN),
    [props.today],
  );
  const preselect =
    props.preselect && days.some((d) => d.date === props.preselect?.date)
      ? props.preselect
      : null;
  const [date, setDate] = useState(preselect?.date ?? props.today);
  // The notice's time, picked once the grid of the chosen service loads.
  const [pendingTime, setPendingTime] = useState(preselect?.time ?? null);
  const [slot, setSlot] = useState<{ startsAt: Date; endsAt: Date } | null>(
    null,
  );
  const [error, setError] = useState<string>();
  // The sheet holds day + time ("when"), then the client's details.
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState(false);

  const service = profile.services.find((s) => s.id === serviceId);

  const slots = useQuery({
    ...trpc.publicBooking.slots.queryOptions(
      serviceId ? { slug: profile.slug, serviceId, date } : skipToken,
    ),
    // Availability changes under us (other clients, the barber): never serve a stale grid.
    staleTime: 0,
  });
  // One shot: cleared on the first loaded grid, so it never fights the client's own pick.
  useEffect(() => {
    if (!pendingTime || !slots.data) return;
    const match = slots.data.slots.find(
      (s) => timeOf(s.startsAt, profile.timezone) === pendingTime,
    );
    if (match) setSlot(match);
    setPendingTime(null);
  }, [pendingTime, slots.data, profile.timezone]);

  const groups = useMemo(
    () => groupSlots(slots.data?.slots ?? [], profile.timezone),
    [slots.data, profile.timezone],
  );

  const create = useMutation(
    trpc.publicBooking.create.mutationOptions({
      // The confirmation lives on the booking's own page: a reload or "back"
      // must not lose it (it held the only link to cancel).
      onSuccess: (result) =>
        router.push(`/reserva/${result.accessToken}?nuevo=1`),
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
      {preselect && (
        <p className="mb-4 rounded-2xl bg-secondary px-4 py-3 text-sm font-semibold">
          Se liberó un turno:{" "}
          {days.find((d) => d.date === preselect.date)?.label} a las{" "}
          {preselect.time}. Elegí el servicio para reservarlo.
        </p>
      )}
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

      <div className="mt-6">
        <WaitlistJoin slug={profile.slug} today={props.today} />
      </div>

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
                // Still busy after success: the sheet stays up until the page changes.
                isPending={create.isPending || create.isSuccess}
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
                      // The notice's time belongs to its own day only.
                      setPendingTime(null);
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
