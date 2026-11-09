"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronRightIcon } from "@radix-ui/react-icons";
import { useQueries } from "@tanstack/react-query";

import { forgetBooking, savedBookings } from "~/lib/my-bookings";
import { bookingWhen } from "~/lib/public-booking-links";
import { useTRPC } from "~/trpc/react";

const isNotFound = (error: unknown) =>
  (error as { data?: { code?: string } } | null)?.data?.code === "NOT_FOUND";

/**
 * "Tus turnos": this browser's upcoming bookings with the barber, each linking
 * to its private page. Read after mount (localStorage), so the server render
 * and the first client render agree.
 */
export function MyBookings(props: { slug: string }) {
  const trpc = useTRPC();
  const [tokens, setTokens] = useState<string[]>([]);
  useEffect(() => {
    setTokens(savedBookings(props.slug).map((b) => b.token));
  }, [props.slug]);

  const results = useQueries({
    queries: tokens.map((token) => ({
      ...trpc.publicBooking.get.queryOptions({ token }),
      retry: false,
    })),
  });

  // Forget what will never show again; a failed load (network) stays for next time.
  // canCancel is "active and not started yet" (no notice window on the server):
  // if one is added, forget on "not upcoming" instead, or bookings vanish early.
  useEffect(() => {
    results.forEach((r, i) => {
      const token = tokens[i];
      if (!token) return;
      if ((r.data && !r.data.canCancel) || isNotFound(r.error))
        forgetBooking(token);
    });
  }, [results, tokens]);

  const upcoming = tokens.flatMap((token, i) => {
    const data = results[i]?.data;
    return data?.canCancel ? [{ token, data }] : [];
  });
  if (upcoming.length === 0) return null;

  return (
    <section className="space-y-3 pb-6">
      <h2 className="text-lg font-bold">Tus turnos</h2>
      <ul className="space-y-2">
        {upcoming.map(({ token, data }) => (
          <li key={token}>
            <Link
              href={`/reserva/${token}`}
              className="flex items-center justify-between gap-3 rounded-2xl bg-secondary p-4"
            >
              <span>
                <span className="block font-bold">
                  {data.service?.name ?? "Turno"}
                </span>
                <span className="block text-sm tabular-nums text-muted-foreground">
                  {bookingWhen(data.startsAt, data.endsAt, data.timezone)}
                </span>
              </span>
              <ChevronRightIcon aria-hidden className="size-5 shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
