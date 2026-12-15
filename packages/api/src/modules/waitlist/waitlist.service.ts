import { TZDate } from "@date-fns/tz";
import { TRPCError } from "@trpc/server";

import type { Plan } from "@acme/db/access-rules";
import { isAccessBlocked, planOf } from "@acme/db/access-rules";

import type { PushDevice, PushSenderPort } from "../../lib/web-push-sender";
import type { WaitlistRepository } from "./waitlist.repository";
import { agendaUnavailableError } from "../../auth/access";
import { addDays, localDate, localMidnight } from "../../lib/calendar-day";
import { UnconfirmedSendError } from "../../lib/unconfirmed-send-error";
import { visiblePhone } from "../demo/demo-phone";

export interface WaitlistServiceDeps {
  repository: Pick<
    WaitlistRepository,
    | "findProfile"
    | "findProfessional"
    | "upsertEntry"
    | "listOpen"
    | "claimNotice"
    | "releasePush"
    | "listFreedSlots"
    | "listNotices"
    | "listOpenWithoutPush"
    | "findOpenEntry"
    | "markBooked"
    | "expireDue"
    | "isSlotTaken"
    | "hasOpenEntryForPhone"
  >;
  /** null = VAPID keys not configured: waiting clients are told by WhatsApp. */
  sender: PushSenderPort | null;
  /**
   * Whether the client proved this WhatsApp: `proven` (a valid proof, or the
   * barber needs no code), `code_free` (the plan's WhatsApp messages are spent,
   * so no code could be sent) or `missing`. Joining replaces the entry of that
   * phone, so without a proof anyone could rename another client's entry and
   * redirect its push: `code_free` may only add a new entry.
   */
  phoneProof: (
    owner: { accountId: string; clerkUserId: string | null; plan: Plan },
    phone: string,
    proofToken?: string,
  ) => Promise<"proven" | "code_free" | "missing">;
  now?: () => Date;
  log?: (message: string, error: unknown) => void;
}

export type Band = "morning" | "afternoon" | "any";

/** What booking modules tell the waitlist. Both never throw. */
export interface WaitlistHooks {
  onSlotFreed: (slot: {
    accountId: string;
    professionalId: string;
    startsAt: Date;
  }) => Promise<void>;
  onBooked: (
    professionalId: string,
    phone: string | null,
    accountId?: string,
  ) => Promise<void>;
}
export const NO_WAITLIST: WaitlistHooks = {
  onSlotFreed: () => Promise.resolve(),
  onBooked: () => Promise.resolve(),
};

const HOUR_MS = 60 * 60 * 1000;
/** A slot freed closer than this is not offered: nobody gets there in time. */
export const MIN_NOTICE_HOURS = 2;
/** An entry without a preferred day lasts this long. */
export const ANY_DAY_DAYS = 7;
/** Morning ends at 13:00 local. */
const AFTERNOON_FROM_HOUR = 13;
const MAX_AHEAD_DAYS = 60;

const pad = (n: number) => String(n).padStart(2, "0");
const WEEKDAYS = [
  "domingo",
  "lunes",
  "martes",
  "miércoles",
  "jueves",
  "viernes",
  "sábado",
];

const wall = (instant: Date, timeZone: string) =>
  new TZDate(instant.getTime(), timeZone);
export const bandOf = (instant: Date, timeZone: string): Band =>
  wall(instant, timeZone).getHours() < AFTERNOON_FROM_HOUR
    ? "morning"
    : "afternoon";
const fits = (wanted: Band, band: Band) => wanted === "any" || wanted === band;
const hhmm = (instant: Date, timeZone: string) => {
  const t = wall(instant, timeZone);
  return `${pad(t.getHours())}:${pad(t.getMinutes())}`;
};
/** "lunes 9/11" on the wall clock of `timeZone`. */
const dayLabel = (instant: Date, timeZone: string) => {
  const t = wall(instant, timeZone);
  return `${WEEKDAYS[t.getDay()]} ${t.getDate()}/${t.getMonth() + 1}`;
};
/**
 * Waits for `work` at most `ms`: a cancellation answers the user even when
 * the waitlist fan-out (claims and pushes) is slow. Never rejects.
 */
export const withinBudget = (work: Promise<void>, ms: number) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    void work
      .catch(() => undefined)
      .finally(() => {
        clearTimeout(timer);
        resolve();
      });
  });

/** The public page with the freed day and time preselected. */
export const bookingLink = (slug: string, instant: Date, timeZone: string) =>
  `/${slug}?fecha=${localDate(instant, timeZone)}&hora=${hhmm(instant, timeZone)}`;

/**
 * The waitlist that fills a cancelled slot. Clients join from the public page;
 * a cancellation tells the matching ones at once (push now, or the barber's
 * WhatsApp list), and the first who books keeps the slot (the booking's
 * no-overlap constraint settles the race).
 */
export const createWaitlistService = ({
  repository,
  sender,
  phoneProof,
  now = () => new Date(),
  log = (message, error) => console.error(message, error),
}: WaitlistServiceDeps) => {
  const join = async (input: {
    slug: string;
    clientName: string;
    clientPhone: string;
    preferredDate: string | null;
    preferredBand: Band;
    device?: PushDevice;
    proofToken?: string;
  }) => {
    const profile = await repository.findProfile(input.slug);
    if (!profile)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "No encontramos a este profesional",
      });
    const current = now();
    if (isAccessBlocked(profile, current)) throw agendaUnavailableError();
    const today = localDate(current, profile.timezone);
    const date = input.preferredDate;
    if (date && (date < today || date > addDays(today, MAX_AHEAD_DAYS)))
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Elegí un día entre hoy y los próximos 60 días",
      });
    const owner = {
      accountId: profile.accountId,
      clerkUserId: profile.clerkUserId,
      plan: planOf(profile, current),
    };
    const proof = await phoneProof(owner, input.clientPhone, input.proofToken);
    if (proof === "missing")
      // FORBIDDEN, not PRECONDITION_FAILED: that one already means "no push".
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Verificá tu WhatsApp con un código para anotarte.",
      });
    if (
      proof === "code_free" &&
      (await repository.hasOpenEntryForPhone(
        profile.accountId,
        profile.professionalId,
        input.clientPhone,
      ))
    )
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Ya estás anotado en la lista de espera con este WhatsApp.",
      });
    if (input.device && !sender)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Los avisos al celular no están disponibles",
      });
    await repository.upsertEntry({
      accountId: profile.accountId,
      professionalId: profile.professionalId,
      clientName: input.clientName,
      clientPhone: input.clientPhone,
      preferredDate: date,
      preferredBand: input.preferredBand,
      device: input.device ?? null,
      // The end of the chosen day, or a week when any day works.
      expiresAt: date
        ? localMidnight(addDays(date, 1), profile.timezone)
        : new Date(current.getTime() + ANY_DAY_DAYS * 24 * HOUR_MS),
    });
    return { ok: true as const };
  };

  /**
   * A cancelled appointment: push to every matching client with a device,
   * now. The rest wait in the barber's list. Never throws: a cancellation
   * must not fail because of the waitlist.
   */
  const onSlotFreed = async (slot: {
    accountId: string;
    professionalId: string;
    startsAt: Date;
  }) => {
    try {
      const current = now();
      if (
        slot.startsAt.getTime() - current.getTime() <=
        MIN_NOTICE_HOURS * HOUR_MS
      )
        return;
      if (!sender) return;
      const pro = await repository.findProfessional(
        slot.accountId,
        slot.professionalId,
      );
      if (!pro) return;
      // An expired account takes no bookings: telling a client a slot opened would mislead.
      if (isAccessBlocked(pro, current)) return;
      // Someone may have taken it again (a new hold, say) before this runs.
      if (
        await repository.isSlotTaken(
          slot.accountId,
          slot.professionalId,
          slot.startsAt,
          current,
        )
      )
        return;
      const band = bandOf(slot.startsAt, pro.timezone);
      const entries = await repository.listOpen(
        slot.accountId,
        slot.professionalId,
        localDate(slot.startsAt, pro.timezone),
        current,
      );
      await Promise.all(
        entries
          .filter((e) => fits(e.preferredBand, band))
          .map(async (e) => {
            if (!e.endpoint || !e.p256dh || !e.auth) return;
            if (
              !(await repository.claimNotice(
                slot.accountId,
                e.id,
                slot.startsAt,
                "push",
                current,
              ))
            )
              return;
            const sent = await Promise.resolve()
              .then(() =>
                sender.send(
                  {
                    endpoint: e.endpoint ?? "",
                    p256dh: e.p256dh ?? "",
                    auth: e.auth ?? "",
                  },
                  {
                    title: "Se liberó un turno",
                    body: `Se liberó un turno ${dayLabel(slot.startsAt, pro.timezone)} ${hhmm(slot.startsAt, pro.timezone)} con ${pro.name}`,
                    url: bookingLink(pro.slug, slot.startsAt, pro.timezone),
                  },
                ),
              )
              .catch((error: unknown) => {
                // The push may still arrive: releasing would offer it twice.
                if (error instanceof UnconfirmedSendError) {
                  log("waitlist: push unconfirmed, kept as sent", error);
                  return null;
                }
                return {
                  ok: false as const,
                  gone: false,
                  error: error instanceof Error ? error.message : String(error),
                };
              });
            if (!sent || sent.ok) return;
            // The barber's WhatsApp list offers it instead.
            log("waitlist: push failed", sent.error);
            try {
              await repository.releasePush(e.id, slot.startsAt);
            } catch (error) {
              log("waitlist: could not release a failed push", error);
            }
          }),
      );
    } catch (error) {
      log("waitlist: could not tell the waitlist about a freed slot", error);
    }
  };

  /**
   * "Avisar a lista de espera": each still-free cancelled slot (more than 2 h
   * ahead) paired with each matching client without push not yet told.
   */
  const pending = async (
    accountId: string,
    professionalId: string,
    clerkUserId?: string,
  ) => {
    const pro = await repository.findProfessional(accountId, professionalId);
    if (!pro)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Cuenta no encontrada",
      });
    const current = now();
    // An expired account takes no bookings: inviting clients to a slot would mislead.
    if (isAccessBlocked(pro, current))
      return { timezone: pro.timezone, professionalName: pro.name, items: [] };
    const [slots, entries] = await Promise.all([
      repository.listFreedSlots(
        accountId,
        professionalId,
        new Date(current.getTime() + MIN_NOTICE_HOURS * HOUR_MS),
        current,
      ),
      repository.listOpenWithoutPush(accountId, professionalId, current),
    ]);
    const told = new Set(
      (
        await repository.listNotices(
          accountId,
          entries.map((e) => e.id),
        )
      ).map((n) => `${n.entryId}|${n.startsAt.getTime()}`),
    );
    const items = slots
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
      .flatMap((slot) => {
        const date = localDate(slot.startsAt, pro.timezone);
        const band = bandOf(slot.startsAt, pro.timezone);
        return entries
          .filter(
            (e) =>
              (e.preferredDate === null || e.preferredDate === date) &&
              fits(e.preferredBand, band) &&
              !told.has(`${e.id}|${slot.startsAt.getTime()}`),
          )
          .map((e) => ({
            entryId: e.id,
            clientName: e.clientName,
            clientPhone: e.clientPhone,
            startsAt: slot.startsAt,
            bookingUrl: bookingLink(pro.slug, slot.startsAt, pro.timezone),
          }));
      });
    return {
      timezone: pro.timezone,
      professionalName: pro.name,
      items: items.map((item) => ({
        ...item,
        clientPhone: visiblePhone(item.clientPhone, clerkUserId),
      })),
    };
  };

  /** The barber wrote to the client: drop that pair from the list. */
  const markNotified = async (
    accountId: string,
    professionalId: string,
    entryId: string,
    startsAt: Date,
  ) => {
    const entry = await repository.findOpenEntry(
      accountId,
      professionalId,
      entryId,
    );
    if (!entry)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Ese cliente ya no está en la lista de espera",
      });
    await repository.claimNotice(
      accountId,
      entryId,
      startsAt,
      "whatsapp_manual",
      now(),
    );
    return { ok: true as const };
  };

  /** The person booked with the barber. Never throws: the booking stands. */
  const onBooked = async (
    professionalId: string,
    phone: string | null,
    accountId?: string,
  ) => {
    if (!phone) return;
    try {
      if (accountId)
        await repository.markBooked(professionalId, phone, accountId);
      else await repository.markBooked(professionalId, phone);
    } catch (error) {
      log("waitlist: could not close an entry after a booking", error);
    }
  };

  /** For the daily cron: entries whose day passed (or whose week ran out). */
  const expireDue = () => repository.expireDue(now());

  return { join, onSlotFreed, pending, markNotified, onBooked, expireDue };
};
export type WaitlistService = ReturnType<typeof createWaitlistService>;
