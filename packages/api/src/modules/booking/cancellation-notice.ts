import { TZDate } from "@date-fns/tz";

import { isAccessBlocked, planOf } from "@acme/db/access-rules";

import type { WhatsAppBudgetPort } from "../../lib/whatsapp-budget";
import type { BookingRepository } from "./booking.repository";
import type { WhatsAppCancellationPort } from "./booking.service";
import { localDate } from "../../lib/calendar-day";
import { UnconfirmedSendError } from "../../lib/unconfirmed-send-error";

type CancelledBooking = NonNullable<
  Awaited<ReturnType<BookingRepository["markCancelled"]>>
>;

export const createCancellationNotice =
  ({
    repository,
    sender,
    isDemoUser,
    whatsappBudget,
    log,
  }: {
    repository: Pick<
      BookingRepository,
      | "findCancellationNoticeProfile"
      | "claimCancellationNotice"
      | "releaseCancellationNotice"
    >;
    sender: WhatsAppCancellationPort | undefined;
    isDemoUser: (clerkUserId: string | null) => boolean;
    whatsappBudget: WhatsAppBudgetPort;
    log: (message: string, error: unknown) => void;
  }) =>
  async (
    {
      accountId,
      professionalId,
    }: { accountId: string; professionalId: string },
    booking: CancelledBooking,
    at: Date,
    reason: string | null,
    clerkUserId: string | null,
  ) => {
    if (
      !sender ||
      booking.kind !== "appointment" ||
      booking.cancelledBy !== "professional" ||
      booking.createdBy !== null ||
      booking.accessToken === null ||
      !booking.clientPhone ||
      booking.startsAt <= at ||
      isDemoUser(clerkUserId)
    )
      return false;

    try {
      const profile = await repository.findCancellationNoticeProfile(
        accountId,
        professionalId,
      );
      if (!profile || isAccessBlocked(profile, at)) return false;
      // A paid message from the plan's bucket; past it the professional's wa.me draft remains.
      if (!(await whatsappBudget(accountId, planOf(profile, at), at)))
        return false;

      const date = localDate(booking.startsAt, profile.timezone)
        .split("-")
        .reverse()
        .join("/");
      const local = new TZDate(booking.startsAt.getTime(), profile.timezone);
      const time = [local.getHours(), local.getMinutes()]
        .map((part) => String(part).padStart(2, "0"))
        .join(":");
      const name = profile.name.replace(/\s+/g, " ").trim() || "el negocio";
      const args = [accountId, professionalId, booking.id, at] as const;
      if (!(await repository.claimCancellationNotice(...args))) return false;
      try {
        if (
          await sender.send(
            booking.clientPhone,
            {
              name,
              date,
              time,
              reason: reason ?? "No informado",
              slug: profile.slug,
            },
            { accountId, bookingId: booking.id },
          )
        )
          return true;
      } catch (error) {
        if (error instanceof UnconfirmedSendError) {
          log("cancellation notice: send unconfirmed", {
            bookingId: booking.id,
            error,
          });
          return false;
        }
        log("cancellation notice: send failed", {
          bookingId: booking.id,
          error,
        });
      }
      await repository.releaseCancellationNotice(...args);
    } catch (error) {
      log("cancellation notice: preparation or claim update failed", {
        bookingId: booking.id,
        error,
      });
    }
    return false;
  };
