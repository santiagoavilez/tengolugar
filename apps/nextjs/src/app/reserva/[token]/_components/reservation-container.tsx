"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import type { RouterOutputs } from "@acme/api";
import { Button } from "@acme/ui/button";

import type { LateProofOutcome } from "~/app/_components/deposit-proof-container";
import { BookingReminder } from "~/app/_components/booking-reminder";
import { Confirmation } from "~/app/_components/confirmation";
import { DemoStrip } from "~/app/_components/demo-strip";
import { DepositProofContainer } from "~/app/_components/deposit-proof-container";
import { PageLoader } from "~/app/_components/page-loader";
import { saveBooking } from "~/lib/my-bookings";
import { bookingDays, groupSlots } from "~/lib/public-booking-days";
import { bookingMessage, bookingWhen } from "~/lib/public-booking-links";
import { timeOf, todayIn } from "~/lib/schedule-exceptions";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { DemoBookingClosing } from "./demo-booking-closing";
import { ReschedulePanel } from "./reschedule-panel";
import { ReservationView } from "./reservation-view";

// Same horizon as the booking flow on the barber's page.
const DAYS_SHOWN = 14;
const RESERVATION_POLL_MS = 30_000;

const isNotFound = (error: { data?: { code?: string } | null } | null) =>
  error?.data?.code === "NOT_FOUND";

// The server decides; this only warns before the client picks a time they
// could not change again.
const insideWindow = (startsAt: Date, hours: number) =>
  hours > 0 && startsAt.getTime() - Date.now() < hours * 3_600_000;

/**
 * /reserva/{token}: reads, cancels and reschedules ONE booking, keyed only by its private
 * token. `fresh` (`?nuevo=1`, set by the booking flow) shows the "¡Listo!"
 * confirmation instead, so a reload right after booking keeps it.
 */
export function ReservationContainer(props: {
  token: string;
  fresh?: boolean;
  initialData?: RouterOutputs["publicBooking"]["get"];
}) {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const [lastLateProof, setLastLateProof] = useState<{
    token: string;
    outcome: LateProofOutcome;
  }>();
  // Rescheduling: the picked day, then the picked start (null = closed).
  const [rescheduleDate, setRescheduleDate] = useState<string | null>(null);
  const [newStart, setNewStart] = useState<Date | null>(null);

  const query = useQuery({
    ...trpc.publicBooking.get.queryOptions({ token: props.token }),
    initialData: props.initialData,
    // An unknown token will not become known by retrying.
    retry: false,
    staleTime: 0,
    refetchInterval: ({ state }) =>
      state.data && !isNotFound(state.error) ? RESERVATION_POLL_MS : false,
    refetchIntervalInBackground: false,
  });
  const refreshDeposit = useCallback(
    (outcome?: LateProofOutcome) => {
      if (outcome) setLastLateProof({ token: props.token, outcome });
      void queryClient.invalidateQueries(trpc.publicBooking.get.pathFilter());
    },
    [props.token, queryClient, trpc],
  );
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

  // NOT_FOUND is authoritative even after a successful load; other errors keep
  // the cached booking on screen.
  const bookingData = isNotFound(query.error) ? undefined : query.data;
  const timezone = bookingData?.timezone;
  const days = useMemo(
    () =>
      timezone ? bookingDays(todayIn(new Date(), timezone), DAYS_SHOWN) : [],
    [timezone],
  );
  const slots = useQuery({
    ...trpc.publicBooking.rescheduleSlots.queryOptions(
      rescheduleDate ? { token: props.token, date: rescheduleDate } : skipToken,
    ),
    // Availability changes under us: never serve a stale grid.
    staleTime: 0,
  });
  const groups = useMemo(
    () => (timezone ? groupSlots(slots.data?.slots ?? [], timezone) : []),
    [slots.data, timezone],
  );
  const closeReschedule = () => {
    setRescheduleDate(null);
    setNewStart(null);
  };
  const reschedule = useMutation(
    trpc.publicBooking.reschedule.mutationOptions({
      onSuccess: async () => {
        closeReschedule();
        setError(undefined);
        await queryClient.invalidateQueries(
          trpc.publicBooking.get.pathFilter(),
        );
      },
      onError: (e) => {
        setError(errorMessage(e));
        setNewStart(null);
        void queryClient.invalidateQueries(
          trpc.publicBooking.rescheduleSlots.pathFilter(),
        );
        void queryClient.invalidateQueries(trpc.publicBooking.get.pathFilter());
      },
    }),
  );

  // Remember an upcoming booking for "Tus turnos" on the barber's page.
  const slug = bookingData?.isUpcoming ? bookingData.professional.slug : null;
  useEffect(() => {
    if (slug) saveBooking({ token: props.token, slug });
  }, [slug, props.token]);

  if (query.isPending) return <PageLoader />;

  if (!bookingData)
    return (
      <div className="space-y-4 text-center">
        <h1 className="text-2xl font-bold">No encontramos este turno</h1>
        <p className="text-muted-foreground">
          {isNotFound(query.error)
            ? "Revisá que el link esté completo."
            : "No pudimos cargarlo. Probá de nuevo en un rato."}
        </p>
        <Button asChild variant="outline">
          <Link href="/">Ir al inicio</Link>
        </Button>
      </div>
    );

  const data = bookingData;
  const pendingDeposit = data.status === "pending_deposit";
  const lateOutcome =
    data.lateDeposit === "taken" ||
    data.lateDeposit === "follow_up" ||
    data.lateDeposit === "reactivated"
      ? data.lateDeposit
      : (pendingDeposit || data.status === "expired") &&
          lastLateProof?.token === props.token
        ? lastLateProof.outcome
        : undefined;
  const notReactivated = lateOutcome === "taken" || lateOutcome === "follow_up";
  const locationName = data.locationName?.trim();
  const business = locationName?.length ? locationName : data.professional.name;
  const depositState =
    lateOutcome === "taken" ? (
      <p role="status">
        El lugar ya fue tomado. Le avisamos a {business} para que te devuelva la
        seña o te ofrezca otro horario.
      </p>
    ) : lateOutcome === "follow_up" ? (
      <p role="status">
        Recibimos tu comprobante, pero el turno no se reactivó. Le avisamos a{" "}
        {business} para que revise la seña.
      </p>
    ) : (!data.depositExpired || data.lateDeposit === "upload") &&
      data.deposit ? (
      <DepositProofContainer
        key={props.token}
        token={props.token}
        deposit={data.deposit}
        late={data.lateDeposit === "upload"}
        reactivated={lateOutcome === "reactivated"}
        canReplace={pendingDeposit && data.isUpcoming}
        onChanged={refreshDeposit}
      />
    ) : lateOutcome === "reactivated" ? (
      <p role="status">Recibimos tu comprobante, tu turno sigue en pie</p>
    ) : null;
  const deposit = (
    <>
      {depositState}
      {data.hasDepositProof && (
        <Button asChild variant="outline" className="w-full">
          <a
            href={`/api/deposit-proof/client?token=${encodeURIComponent(props.token)}`}
            target="_blank"
            rel="noreferrer"
            referrerPolicy="no-referrer"
          >
            Ver comprobante
          </a>
        </Button>
      )}
    </>
  );
  // The demo's bookings keep the demo banner (the way to the panel).
  const banner = data.isDemo && (
    <div className="-mx-4 -mt-10 mb-6">
      <DemoStrip where="reservation" />
    </div>
  );
  if (
    props.fresh &&
    data.isUpcoming &&
    data.status !== "cancelled" &&
    !notReactivated
  ) {
    const serviceName = data.service?.name ?? "Turno";
    return (
      <>
        {banner}
        {data.isDemo && <DemoBookingClosing />}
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
          pendingDeposit={pendingDeposit}
          deposit={deposit}
        />
      </>
    );
  }

  return (
    <>
      {banner}
      <ReservationView
        data={
          notReactivated
            ? {
                ...data,
                isUpcoming: false,
                canCancel: false,
                canReschedule: false,
                depositExpired: true,
              }
            : data
        }
        confirmingCancel={confirming}
        isCancelling={cancel.isPending}
        error={error}
        onAskCancel={() => {
          closeReschedule();
          setConfirming(true);
        }}
        onAskReschedule={() => {
          setError(undefined);
          setRescheduleDate(days[0]?.date ?? null);
        }}
        rescheduler={
          !notReactivated &&
          rescheduleDate && (
            <ReschedulePanel
              days={days}
              date={rescheduleDate}
              groups={groups}
              selected={newStart}
              selectedLabel={
                newStart ? timeOf(newStart, data.timezone) : undefined
              }
              isLoading={slots.isPending}
              isError={slots.isError}
              isSaving={reschedule.isPending}
              warning={
                newStart && insideWindow(newStart, data.cancellationWindowHours)
                  ? `Este horario está a menos de ${data.cancellationWindowHours} h: después no vas a poder cambiarlo ni cancelarlo desde el link.`
                  : undefined
              }
              onDate={(date) => {
                setRescheduleDate(date);
                setNewStart(null);
                setError(undefined);
              }}
              onSlot={(startsAt) => {
                setError(undefined);
                setNewStart(startsAt);
              }}
              onConfirm={() =>
                newStart &&
                reschedule.mutate({ token: props.token, startsAt: newStart })
              }
              onBack={() => {
                closeReschedule();
                setError(undefined);
              }}
            />
          )
        }
        onKeep={() => setConfirming(false)}
        onConfirmCancel={() => cancel.mutate({ token: props.token })}
        reminder={
          <BookingReminder token={props.token} deposit={pendingDeposit} />
        }
        deposit={deposit}
        lateOutcome={lateOutcome}
        lateUploadClosed={data.lateDeposit === "closed"}
      />
    </>
  );
}
