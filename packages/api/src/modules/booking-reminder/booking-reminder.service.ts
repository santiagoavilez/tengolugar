import { TZDate } from "@date-fns/tz";
import { TRPCError } from "@trpc/server";

import type { PushDevice, PushSenderPort } from "../../lib/web-push-sender";
import type { BookingReminderRepository } from "./booking-reminder.repository";

export interface BookingReminderServiceDeps {
  repository: Pick<
    BookingReminderRepository,
    | "findBookingByToken"
    | "hasReminder"
    | "upsert"
    | "remove"
    | "listUnsent"
    | "claim"
    | "drop"
  >;
  /** null = VAPID keys not configured: the feature is off. */
  sender: PushSenderPort | null;
  publicKey: string | null;
  now?: () => Date;
  log?: (message: string, error: unknown) => void;
}

const ACTIVE = ["confirmed", "pending_deposit"];
const HOUR_MS = 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, "0");
/** "YYYY-MM-DD" of an instant on the wall clock of `timeZone`. */
const localDate = (instant: Date, timeZone: string) => {
  const t = new TZDate(instant.getTime(), timeZone);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
};
const nextDay = (date: string) => {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
};
const localTime = (instant: Date, timeZone: string) => {
  const t = new TZDate(instant.getTime(), timeZone);
  return `${pad(t.getHours())}:${pad(t.getMinutes())}`;
};

/**
 * The client's day-before reminder. Opt-in is keyed only by the booking's
 * private token (the same key `/reserva/{token}` uses); `sendDue` runs from
 * the daily cron and reminds every booking that starts TOMORROW in its
 * account's zone, once.
 */
export const createBookingReminderService = ({
  repository,
  sender,
  publicKey,
  now = () => new Date(),
  log = (message, error) => console.error(message, error),
}: BookingReminderServiceDeps) => {
  const requireBooking = async (token: string) => {
    const booking = await repository.findBookingByToken(token);
    if (!booking)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "No encontramos este turno",
      });
    return booking;
  };

  const status = async (token: string) => {
    const booking = await requireBooking(token);
    return { on: await repository.hasReminder(booking.id) };
  };

  const subscribe = async (token: string, device: PushDevice) => {
    if (!sender)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Los recordatorios no están disponibles",
      });
    const booking = await requireBooking(token);
    if (!ACTIVE.includes(booking.status) || booking.startsAt <= now())
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Este turno ya no admite recordatorios",
      });
    await repository.upsert(booking.accountId, booking.id, device);
  };

  const unsubscribe = async (token: string) => {
    const booking = await requireBooking(token);
    await repository.remove(booking.id);
  };

  const dropLogged = async (id: string) => {
    try {
      await repository.drop(id);
    } catch (error) {
      log("reminder: could not delete a failed reminder", error);
    }
  };

  /**
   * Never throws per reminder: one bad device must not stop the rest. Each
   * reminder is claimed before its push (at most once even if runs overlap);
   * a failed push deletes it instead of being retried.
   */
  const sendDue = async () => {
    const result = { sent: 0, dropped: 0, failed: 0 };
    if (!sender) return result;
    const current = now();
    // Tomorrow in any zone falls inside the next 48 h; the zone check below
    // keeps only the bookings whose LOCAL date is tomorrow.
    const rows = await repository.listUnsent(
      current,
      new Date(current.getTime() + 48 * HOUR_MS),
    );
    const invalidZone: string[] = [];
    const tomorrow = rows.filter((r) => {
      try {
        return (
          localDate(r.startsAt, r.timezone) ===
          nextDay(localDate(current, r.timezone))
        );
      } catch (error) {
        // A broken account zone must not stop everyone else's reminders.
        log("reminder: dropped, invalid time zone", error);
        invalidZone.push(r.id);
        return false;
      }
    });
    // Dropped like a failed push, so the agenda tells the barber to use WhatsApp.
    await Promise.all(
      invalidZone.map(async (id) => {
        result.failed++;
        await dropLogged(id);
      }),
    );
    await Promise.all(
      tomorrow.map(async (r) => {
        try {
          if (!(await repository.claim(r.id, current))) return;
        } catch (error) {
          log("reminder: could not claim a reminder", error);
          result.failed++;
          return;
        }
        // A throw here (sender, a bad zone) is a failed push like any other:
        // the claimed row must still be dropped and the run must go on.
        const sent = await Promise.resolve()
          .then(() =>
            sender.send(
              { endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth },
              {
                title: "Mañana tenés turno",
                body: `${r.serviceName ?? "Turno"} con ${r.professionalName} a las ${localTime(r.startsAt, r.timezone)}`,
                url: `/reserva/${r.accessToken}`,
              },
            ),
          )
          .catch((error: unknown) => ({
            ok: false as const,
            gone: false,
            error: error instanceof Error ? error.message : String(error),
          }));
        if (sent.ok) {
          result.sent++;
          return;
        }
        // No retry (the push service already holds it 24 h for an offline
        // phone): the row goes, so the agenda tells the barber to use WhatsApp.
        log("reminder: send failed", sent.error);
        if (sent.gone) result.dropped++;
        else result.failed++;
        await dropLogged(r.id);
      }),
    );
    return result;
  };

  return {
    publicKey: () => publicKey,
    status,
    subscribe,
    unsubscribe,
    sendDue,
  };
};
export type BookingReminderService = ReturnType<
  typeof createBookingReminderService
>;
