import { TZDate } from "@date-fns/tz";
import { TRPCError } from "@trpc/server";

import { isAccessExpired } from "@acme/db/access-rules";

import type { PushDevice, PushSenderPort } from "../../lib/web-push-sender";
import type { WhatsAppBookingContext } from "../../lib/whatsapp-message-log";
import type { BookingReminderRepository } from "./booking-reminder.repository";
import { addDays, localDate } from "../../lib/calendar-day";
import { UnconfirmedSendError } from "../../lib/unconfirmed-send-error";

/**
 * The client's reminder through the WhatsApp API. Throws when not sent;
 * `UnconfirmedSendError` when it cannot tell.
 */
export interface WhatsAppReminderPort {
  send(
    phone: string,
    reminder: {
      clientName: string;
      serviceName: string;
      date: string;
      time: string;
      professionalName: string;
      place: string;
      helpPhone: string;
      /** The booking's private token: the button opens `/reserva/{token}`. */
      token: string;
    },
    context?: WhatsAppBookingContext,
  ): Promise<void>;
}

export interface BookingReminderServiceDeps {
  repository: Pick<
    BookingReminderRepository,
    | "findBookingByToken"
    | "hasReminder"
    | "upsert"
    | "remove"
    | "listUnsent"
    | "claim"
    | "release"
    | "drop"
    | "listWhatsAppDue"
    | "claimWhatsApp"
    | "releaseWhatsApp"
    | "countWhatsAppReminders"
  >;
  /** null = VAPID keys not configured: the feature is off. */
  sender: PushSenderPort | null;
  publicKey: string | null;
  /** null/absent = the WhatsApp flag is off: nobody is reminded through Meta. */
  whatsapp?: WhatsAppReminderPort | null;
  /** The demo barber's clients are never messaged (fake and visitor phones). */
  isDemoUser?: (clerkUserId: string | null) => boolean;
  now?: () => Date;
  log?: (message: string, error: unknown) => void;
}

const ACTIVE = ["confirmed", "pending_deposit"];
const HOUR_MS = 60 * 60 * 1000;
/** WhatsApp reminders claimed and sent at the same time. */
const WHATSAPP_BATCH = 20;
/** WhatsApp reminders per account and UTC month (the month /admin shows); the rest stay manual. */
export const WHATSAPP_REMINDER_MONTHLY_CAP = 200;

/** No reminder is sent from this local hour on, nor before the first one. */
const SEND_UNTIL_HOUR = 21;
const DAY_BEFORE_FROM_HOUR = 10;
const SAME_DAY_FROM_HOUR = 9;
/** A same-day booking closer than this gets no reminder: no time to act on it. */
const SAME_DAY_MIN_LEAD_MS = 2 * HOUR_MS;
/** How long into an hour its run may still be pending. */
const CURRENT_RUN_GRACE_MS = 5 * 60 * 1000;
/** A reminder push expires after a day at most, like every other push. */
const PUSH_MAX_TTL_SECONDS = 24 * 60 * 60;

/**
 * Whether the hourly cron reminds this booking now, in the account zone:
 * tomorrow's from 10:00 the day before, today's from 09:00 when still 2 h
 * away from the run's hour, never from 21:00 on. Every booking gets one, however late it was
 * booked. Throws on an invalid zone.
 */
export const reminderDue = (
  startsAt: Date,
  timeZone: string,
  current: Date,
): "today" | "tomorrow" | null => {
  const day = localDate(startsAt, timeZone);
  const today = localDate(current, timeZone);
  const hour = new TZDate(current.getTime(), timeZone).getHours();
  if (hour >= SEND_UNTIL_HOUR) return null;
  if (day === addDays(today, 1))
    return hour >= DAY_BEFORE_FROM_HOUR ? "tomorrow" : null;
  if (day !== today || hour < SAME_DAY_FROM_HOUR) return null;
  // From the top of the hour: the run starts seconds late (cold start, purge),
  // and an on-the-hour booking exactly 2 h ahead must not slip to the next run.
  const runHour = Math.floor(current.getTime() / HOUR_MS) * HOUR_MS;
  return startsAt.getTime() - runHour >= SAME_DAY_MIN_LEAD_MS ? "today" : null;
};

/**
 * Whether a later hourly run still reminds this booking. False for one booked
 * too late (after 20:00 for before 11:00 tomorrow, or under ~3 h ahead today):
 * nothing will be sent, so the barber reminds by hand.
 */
export const reminderWindowLeft = (
  startsAt: Date,
  timeZone: string,
  current: Date,
): boolean => {
  // Two or more days ahead: the day-before window is still to come.
  if (localDate(startsAt, timeZone) > addDays(localDate(current, timeZone), 1))
    return true;
  const thisRun = Math.floor(current.getTime() / HOUR_MS) * HOUR_MS;
  // The cron fires on the hour but may run late: early in the hour, count it.
  const firstRun =
    current.getTime() - thisRun < CURRENT_RUN_GRACE_MS
      ? thisRun
      : thisRun + HOUR_MS;
  for (let run = firstRun; run < startsAt.getTime(); run += HOUR_MS)
    if (reminderDue(startsAt, timeZone, new Date(run))) return true;
  return false;
};

/** One line, single spaces; "" when nothing is left. */
const cleanName = (name: string | null) =>
  (name ?? "").replace(/\s+/g, " ").trim();

const pad = (n: number) => String(n).padStart(2, "0");
const localTime = (instant: Date, timeZone: string) => {
  const t = new TZDate(instant.getTime(), timeZone);
  return `${pad(t.getHours())}:${pad(t.getMinutes())}`;
};

/** Fixed names: a Node build without full ICU would answer in English. */
const WEEKDAYS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];
/** "martes 25/11" in the account zone. */
const localReminderDate = (instant: Date, timeZone: string) => {
  const t = new TZDate(instant.getTime(), timeZone);
  return `${WEEKDAYS[t.getDay()]} ${pad(t.getDate())}/${pad(t.getMonth() + 1)}`;
};

/**
 * The client's reminder. Opt-in is keyed only by the booking's private token
 * (the same key `/reserva/{token}` uses); `sendDue` runs from the hourly cron
 * and reminds every booking once, when `reminderDue` says so.
 */
export const createBookingReminderService = ({
  repository,
  sender,
  publicKey,
  whatsapp = null,
  isDemoUser = () => false,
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
   * booking is claimed before its push (at most once even if runs overlap, or
   * if the barber already sent it by WhatsApp); a refused push releases the
   * claim and deletes the device. An unconfirmed send keeps its claim.
   */
  const sendPush = async (current: Date) => {
    const result = { sent: 0, dropped: 0, failed: 0, unconfirmed: 0 };
    if (!sender) return result;
    // Tomorrow in any zone falls inside the next 48 h; `reminderDue` keeps
    // only the bookings due now in their LOCAL zone.
    const rows = await repository.listUnsent(
      current,
      new Date(current.getTime() + 48 * HOUR_MS),
    );
    const invalidZone: string[] = [];
    const dueNow = rows.flatMap((r) => {
      // Expired accounts get no automatic reminder (push or WhatsApp).
      if (isAccessExpired(r, current)) return [];
      try {
        const when = reminderDue(r.startsAt, r.timezone, current);
        return when ? [{ ...r, when }] : [];
      } catch (error) {
        // A broken account zone must not stop everyone else's reminders.
        log("reminder: dropped, invalid time zone", error);
        invalidZone.push(r.id);
        return [];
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
      dueNow.map(async (r) => {
        try {
          if (!(await repository.claim(r.bookingId, r.id, current))) return;
        } catch (error) {
          log("reminder: could not claim a reminder", error);
          result.failed++;
          return;
        }
        // Definite failures release the claim; an unconfirmed send may arrive.
        const sent = await Promise.resolve()
          .then(() =>
            sender.send(
              { endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth },
              {
                title:
                  r.when === "today" ? "Hoy tenés turno" : "Mañana tenés turno",
                body: `${r.serviceName ?? "Turno"} con ${r.professionalName} a las ${localTime(r.startsAt, r.timezone)}`,
                url: `/reserva/${r.accessToken}`,
              },
              // Never delivered after the appointment starts, nor a day late
              // (the title says "Mañana"). Measured at dispatch, not at the run's start.
              {
                ttlSeconds: Math.max(
                  0,
                  Math.min(
                    PUSH_MAX_TTL_SECONDS,
                    Math.floor((r.startsAt.getTime() - now().getTime()) / 1000),
                  ),
                ),
              },
            ),
          )
          .catch((error: unknown) => {
            if (error instanceof UnconfirmedSendError) {
              log("reminder: push send unconfirmed, kept as sent", error);
              result.unconfirmed++;
              return null;
            }
            return {
              ok: false as const,
              gone: false,
              error: error instanceof Error ? error.message : String(error),
            };
          });
        if (!sent) return;
        if (sent.ok) {
          result.sent++;
          return;
        }
        // No retry (the push service already holds it 24 h for an offline
        // phone): the claim is undone and the device goes, so the booking
        // falls into the barber's WhatsApp list.
        log("reminder: send failed", sent.error);
        if (sent.gone) result.dropped++;
        else result.failed++;
        try {
          await repository.release(r.bookingId, r.id);
        } catch (error) {
          log("reminder: could not release a failed reminder", error);
        }
      }),
    );
    return result;
  };

  /**
   * Through Meta, for the clients push does not reach. Same rules as push:
   * claimed before the send, never throws per booking, and a refused send
   * releases the claim so the booking falls into the barber's WhatsApp list.
   * A send Meta never answered keeps its claim: the message may have arrived,
   * and a second one by hand would be a duplicate.
   */
  const sendWhatsApp = async (port: WhatsAppReminderPort, current: Date) => {
    const result = {
      whatsappSent: 0,
      whatsappFailed: 0,
      whatsappUnconfirmed: 0,
    };
    const remind = async (
      r: Awaited<ReturnType<typeof repository.listWhatsAppDue>>[number],
    ) => {
      if (!r.clientPhone || !r.accessToken) return;
      if (isDemoUser(r.professionalClerkUserId)) return;
      if (isAccessExpired(r, current)) return; // each message costs money
      // Only digits reach Meta, whatever format the number was stored in.
      const helpPhone = (r.professionalWhatsapp ?? "").replace(/\D/g, "");
      let slot = false;
      try {
        if (!reminderDue(r.startsAt, r.timezone, current)) return;
        if (!helpPhone) {
          log(
            "reminder: professional without WhatsApp, left in the manual list",
            r.bookingId,
          );
          return;
        }
        // Reserved before the await: a batch claims in parallel.
        slot = takeSlot(r.accountId);
        if (!slot) return;
        if (!(await repository.claimWhatsApp(r.bookingId, current))) {
          giveSlotBack(r.accountId);
          return;
        }
      } catch (error) {
        if (slot) giveSlotBack(r.accountId);
        log("reminder: could not claim a WhatsApp reminder", error);
        result.whatsappFailed++;
        return;
      }
      try {
        await port.send(
          r.clientPhone,
          {
            // Meta refuses an empty parameter and one with line breaks or tabs.
            clientName: cleanName(r.clientName) || "cliente",
            serviceName: cleanName(r.serviceName) || "atención",
            date: localReminderDate(r.startsAt, r.timezone),
            time: localTime(r.startsAt, r.timezone),
            professionalName: r.professionalName,
            place:
              cleanName(r.locationAddress) ||
              cleanName(r.locationName) ||
              "el local",
            helpPhone: `+${helpPhone}`,
            token: r.accessToken,
          },
          { accountId: r.accountId, bookingId: r.bookingId },
        );
        result.whatsappSent++;
      } catch (error) {
        if (error instanceof UnconfirmedSendError) {
          log("reminder: WhatsApp send unconfirmed, kept as sent", error);
          result.whatsappUnconfirmed++;
          return;
        }
        log("reminder: WhatsApp send failed", error);
        result.whatsappFailed++;
        giveSlotBack(r.accountId);
        // One retry: a claim left behind shows "sent" to the barber although
        // the client got nothing.
        const release = async () => repository.releaseWhatsApp(r.bookingId);
        await release()
          .catch(release)
          .catch((releaseError: unknown) =>
            log(
              "reminder: could not release a WhatsApp reminder",
              releaseError,
            ),
          );
      }
    };
    const rows = await repository.listWhatsAppDue(
      current,
      new Date(current.getTime() + 48 * HOUR_MS),
    );
    const month = Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1);
    const nextMonth = new Date(month).setUTCMonth(current.getUTCMonth() + 1);
    const used = new Map(
      (
        await repository.countWhatsAppReminders(
          [...new Set(rows.map((r) => r.accountId))],
          new Date(month),
          new Date(nextMonth),
        )
      ).map((c) => [c.accountId, c.sent]),
    );
    const takeSlot = (accountId: string) => {
      const sent = used.get(accountId) ?? 0;
      if (sent >= WHATSAPP_REMINDER_MONTHLY_CAP) return false;
      used.set(accountId, sent + 1);
      return true;
    };
    const giveSlotBack = (accountId: string) =>
      used.set(accountId, (used.get(accountId) ?? 1) - 1);
    // Bound simultaneous claims and sends without starting the next batch early.
    for (let i = 0; i < rows.length; i += WHATSAPP_BATCH)
      await Promise.all(rows.slice(i, i + WHATSAPP_BATCH).map(remind));
    return result;
  };

  /**
   * Push first, so a booking whose push failed (device dropped) is picked up
   * by WhatsApp in the same run. The WhatsApp counters appear only when it is on.
   */
  const sendDue = async () => {
    const current = now();
    if (!whatsapp) return sendPush(current);
    // With both channels on, a broken run of one must not stop the other nor
    // the cron's later jobs.
    const push = await sendPush(current).catch((error: unknown) => {
      log("reminder: push run failed", error);
      return { sent: 0, dropped: 0, failed: 0, unconfirmed: 0 };
    });
    const viaWhatsApp = await sendWhatsApp(whatsapp, current).catch(
      (error: unknown) => {
        log("reminder: WhatsApp run failed", error);
        return { whatsappSent: 0, whatsappFailed: 0, whatsappUnconfirmed: 0 };
      },
    );
    return { ...push, ...viaWhatsApp };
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
