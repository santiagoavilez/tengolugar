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
    | "markSent"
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

  /** Never throws per reminder: one bad device must not stop the rest. */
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
    const tomorrow = rows.filter(
      (r) =>
        localDate(r.startsAt, r.timezone) ===
        nextDay(localDate(current, r.timezone)),
    );
    await Promise.all(
      tomorrow.map(async (r) => {
        try {
          const sent = await sender.send(
            { endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth },
            {
              title: "Mañana tenés turno",
              body: `${r.serviceName ?? "Turno"} con ${r.professionalName} a las ${localTime(r.startsAt, r.timezone)}`,
              url: `/reserva/${r.accessToken}`,
            },
          );
          if (sent.ok) {
            await repository.markSent(r.id, current);
            result.sent++;
            return;
          }
          log("reminder: send failed", sent.error);
          if (!sent.gone) {
            result.failed++;
            return;
          }
          await repository.drop(r.id);
          result.dropped++;
        } catch (error) {
          log("reminder: could not process a reminder", error);
          result.failed++;
        }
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
