import { randomBytes } from "node:crypto";
import { TZDate } from "@date-fns/tz";
import { TRPCError } from "@trpc/server";

import {
  BOOKING_HORIZON_DAYS,
  isAccessBlocked,
  planOf,
  ScheduleConflictError,
} from "@acme/db";

import type { WhatsAppBudgetPort } from "../../lib/whatsapp-budget";
import type { DepositProofReaderPort } from "../deposit/deposit.service";
import type { NoticeRecorder } from "../notification/notification.service";
import type { BarberNotifier } from "../push/push.service";
import type { WaitlistHooks } from "../waitlist/waitlist.service";
import type { PublicBookingRepository } from "./public-booking.repository";
import { agendaUnavailableError } from "../../auth/access";
import { exclusionViolation } from "../../lib/pg-errors";
import {
  computeProfessionalSlots,
  OPEN_STATUS_DAYS,
  openStatus,
} from "../availability/domain";
import { depositTerms } from "../deposit/deposit-policy";
import {
  DEPOSIT_PROOF_PDF_SUFFIX,
  readDepositProofFile,
} from "../deposit/deposit-proof-file";
import {
  depositState,
  lateDepositState,
  transitionDeposit,
} from "../deposit/deposit-transition";
import { NO_WAITLIST } from "../waitlist/waitlist.service";
import {
  BookingChangedError,
  PhoneLimitError,
} from "./public-booking.repository";

export interface PhoneVerificationPort {
  requestCode(accountId: string, phone: string): Promise<{ expiresAt: Date }>;
  verifyCode(
    accountId: string,
    phone: string,
    code: string,
  ): Promise<{ proofToken: string; expiresAt: Date }>;
  isVerified(
    accountId: string,
    phone: string,
    proofToken?: string,
  ): Promise<boolean>;
}

export interface DepositProofStoragePort {
  folder: string;
  upload(publicId: string, bytes: ArrayBuffer, mime: string): Promise<void>;
  destroy(publicId: string): Promise<void>;
}

export interface PublicBookingServiceDeps {
  repository: PublicBookingRepository;
  phoneVerification: PhoneVerificationPort;
  now?: () => Date;
  /** Injected for tests; the default is 32 random bytes in base64url (43 chars). */
  generateToken?: () => string;
  /** Tells the barber about a new or cancelled booking (push). */
  notifyBarber?: BarberNotifier;
  /** Keeps the same notice in the barber's history. */
  recordNotice?: NoticeRecorder;
  /** Most the visitor waits for the notice; past it the answer goes out anyway. */
  notifyTimeoutMs?: number;
  /** A cancelled appointment frees a slot; a booking closes an entry. */
  waitlist?: WaitlistHooks;
  /** The demo barber (`/demo`): the page shows a demo banner. */
  isDemoUser?: (clerkUserId: string | null) => boolean;
  /** Feature flag: false books without the WhatsApp code (no number yet). */
  requirePhoneCode?: boolean;
  /** The plan's monthly WhatsApp bucket: once empty, bookings need no paid code. */
  whatsappBudget?: WhatsAppBudgetPort;
  depositProofs?: DepositProofStoragePort;
  readDepositProof?: DepositProofReaderPort["read"];
}

const MS_PER_MIN = 60_000;
const MIN_DEPOSIT_BOOKING_LEAD_MIN = 10;
const MIN_DEPOSIT_HOLD_MIN = 5;
/** Anti-abuse: upcoming bookings one phone may hold with the same barber. */
const MAX_UPCOMING_PER_PHONE = 2;
const ACTIVE = ["confirmed", "pending_deposit"];

const notFound = (message: string) =>
  new TRPCError({ code: "NOT_FOUND", message });
const badRequest = (message: string) =>
  new TRPCError({ code: "BAD_REQUEST", message });
const conflict = (message: string) =>
  new TRPCError({ code: "CONFLICT", message });

const pad = (n: number) => String(n).padStart(2, "0");
/** "YYYY-MM-DD" of an instant on the wall clock of `timeZone`. */
const localDate = (instant: Date, timeZone: string) => {
  const t = new TZDate(instant.getTime(), timeZone);
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
};
const WEEKDAYS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
/** "lun 9/11 10:00" on the wall clock of `timeZone`. */
const shortWhen = (instant: Date, timeZone: string) => {
  const t = new TZDate(instant.getTime(), timeZone);
  return `${WEEKDAYS[t.getDay()]} ${t.getDate()}/${t.getMonth() + 1} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
};
const addDays = (date: string, days: number) => {
  const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/**
 * The ONE place that decides how a public booking starts: `pending_deposit`
 * with the account's hold capped at half the time until the slot starts.
 */
const initialState = (
  terms: ReturnType<typeof depositTerms>,
  holdMinutes: number,
  current: Date,
  startsAt: Date,
  businessName: string,
) => {
  if (!terms)
    return {
      status: "confirmed" as const,
      holdExpiresAt: null,
      depositAmount: null,
      depositAlias: null,
    };
  const lead = startsAt.getTime() - current.getTime();
  if (lead < MIN_DEPOSIT_BOOKING_LEAD_MIN * MS_PER_MIN)
    throw new TRPCError({
      code: "UNPROCESSABLE_CONTENT",
      message: `Este turno es muy pronto para reservar online, escribile directamente a ${businessName}`,
    });
  const window = Math.max(
    MIN_DEPOSIT_HOLD_MIN * MS_PER_MIN,
    Math.min(holdMinutes * MS_PER_MIN, lead / 2),
  );
  return {
    status: "pending_deposit" as const,
    holdExpiresAt: new Date(current.getTime() + window),
    depositAmount: terms.amount,
    depositAlias: terms.alias,
  };
};

export const createPublicBookingService = ({
  repository,
  phoneVerification,
  now = () => new Date(),
  generateToken = () => randomBytes(32).toString("base64url"),
  notifyBarber = () => Promise.resolve(),
  recordNotice = () => Promise.resolve(),
  notifyTimeoutMs = 3500,
  waitlist = NO_WAITLIST,
  isDemoUser = () => false,
  requirePhoneCode = true,
  whatsappBudget = () => Promise.resolve(true),
  depositProofs,
  readDepositProof,
}: PublicBookingServiceDeps) => {
  // Each code is a paid message: none for the demo, none past the plan's bucket (S3).
  const needsCode = async ({ professional, account }: Profile) => {
    if (!requirePhoneCode || isDemoUser(professional.clerkUserId)) return false;
    const current = now();
    return whatsappBudget(
      professional.accountId,
      planOf(account, current),
      current,
    );
  };

  // The booking is already committed: a failed or slow notice must never undo
  // it nor hold the visitor's answer past this budget (device lookup included).
  // Awaited, not fire-and-forget: a serverless runtime may stop work that
  // outlives the response.
  const tellBarber = async (
    accountId: string,
    professionalId: string,
    notice: {
      kind: Parameters<NoticeRecorder>[2]["kind"];
      title: string;
      body: string;
      startsAt: Date;
      timeZone: string;
    },
  ) => {
    const { kind, title, body } = notice;
    const url = `/agenda?fecha=${localDate(notice.startsAt, notice.timeZone)}`;
    // History first: it is the record the barber can still read when the push
    // is lost. A failed write is logged and never stops the push.
    try {
      await recordNotice(accountId, professionalId, { kind, title, body, url });
    } catch (error) {
      console.error("Barber notice not kept in history", {
        kind,
        error: error instanceof Error ? error.name : "UnknownError",
      });
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        notifyBarber(accountId, professionalId, { title, body, url }),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, notifyTimeoutMs);
        }),
      ]);
    } catch {
      // The notifier logs its own failures; nothing to do for the visitor.
    } finally {
      clearTimeout(timer);
    }
  };

  type Profile = NonNullable<
    Awaited<ReturnType<typeof repository.findProfile>>
  >;

  const requireProfile = async (slug: string) => {
    const profile = await repository.findProfile(slug);
    if (!profile) throw notFound("No encontramos a este profesional");
    return profile;
  };

  // An expired account takes no new bookings; existing ones are kept (S4).
  const isClosed = (profile: Profile) =>
    isAccessBlocked(profile.account, now());
  const requireOpen = async (slug: string) => {
    const profile = await requireProfile(slug);
    if (isClosed(profile)) throw agendaUnavailableError();
    return profile;
  };

  // Unknown, foreign and inactive services are the same answer to a visitor.
  const requireService = async (profile: Profile, serviceId: string) => {
    const service = await repository.findService(
      profile.professional.accountId,
      profile.professional.id,
      serviceId,
    );
    if (!service?.isActive) throw notFound("Ese servicio no está disponible");
    return service;
  };

  const assertBookableDate = (date: string, profile: Profile) => {
    const today = localDate(now(), profile.account.timezone);
    if (date < today || date > addDays(today, BOOKING_HORIZON_DAYS))
      throw badRequest(
        `Elegí una fecha entre hoy y los próximos ${BOOKING_HORIZON_DAYS} días`,
      );
  };

  /** One local day: whether it has a shift, and its free starts. */
  const dayAvailability = async (
    profile: Profile,
    durationMin: number,
    date: string,
    excludeBookingId?: string,
  ) => {
    const { professional, account } = profile;
    const [y = 0, m = 1, d = 1] = date.split("-").map(Number);
    const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const at = (minute: number) =>
      new Date(
        new TZDate(y, m - 1, d, 0, minute, 0, account.timezone).getTime(),
      );
    const from = at(0);
    const to = at(1440);
    const current = now();

    const [weeklySchedule, exceptions, rows] = await Promise.all([
      repository.listWeekly(professional.accountId, professional.id, dayOfWeek),
      repository.listExceptions(
        professional.accountId,
        professional.id,
        from,
        to,
      ),
      repository.listBookings(
        professional.accountId,
        professional.id,
        from,
        to,
        current,
      ),
    ]);

    const slots = computeProfessionalSlots({
      date,
      timezone: account.timezone,
      slotStepMin: account.slotStepMin,
      durationMin,
      minLeadMinutes: professional.minLeadMinutes,
      now: current,
      weeklySchedule,
      exceptions,
      bookings: rows
        .filter((r) => r.booking.id !== excludeBookingId || !excludeBookingId)
        .map((r) => r.booking),
    });
    return { works: weeklySchedule.length > 0, slots };
  };

  const freeSlots = async (
    profile: Profile,
    durationMin: number,
    date: string,
    excludeBookingId?: string,
  ) =>
    (await dayAvailability(profile, durationMin, date, excludeBookingId)).slots;

  /** Everything a client sees about a barber. Explicit shape: no ids, no settings. */
  const profile = async (slug: string) => {
    const found = await requireProfile(slug);
    const { professional, account } = found;
    const { accountId, id } = professional;
    const current = now();
    // One day past the look-ahead: an exception may cover the last opening.
    const until = new Date(
      current.getTime() + (OPEN_STATUS_DAYS + 1) * 24 * 60 * MS_PER_MIN,
    );
    const [services, week, photos, exceptions] = await Promise.all([
      repository.listActiveServices(accountId, id),
      repository.listWeek(accountId, id),
      repository.listPhotos(accountId, id),
      repository.listExceptions(accountId, id, current, until),
    ]);
    const hours = week.map(({ dayOfWeek, startMinute, endMinute }) => ({
      dayOfWeek,
      startMinute,
      endMinute,
    }));
    return {
      name: professional.name,
      slug: professional.slug,
      photoPublicId: professional.photoPublicId,
      bio: professional.bio,
      whatsapp: professional.whatsapp,
      locationName: account.locationName,
      locationAddress: account.locationAddress,
      city: account.city,
      province: account.province,
      timezone: account.timezone,
      isDemo: isDemoUser(professional.clerkUserId),
      available: !isClosed({ professional, account }),
      phoneCodeRequired: await needsCode(found),
      services,
      hours,
      photos: photos.map((p) => p.publicId),
      status: openStatus({
        now: current,
        timezone: account.timezone,
        weeklySchedule: hours,
        exceptions,
      }),
    };
  };

  const slots = async (slug: string, serviceId: string, date: string) => {
    const found = await requireProfile(slug);
    const service = await requireService(found, serviceId);
    assertBookableDate(date, found);
    return {
      timezone: found.account.timezone,
      date,
      slots: isClosed(found)
        ? []
        : await freeSlots(found, service.durationMin, date),
    };
  };

  /**
   * Monday to Sunday of the week starting at `weekStart`, in the account zone.
   * Each day reuses the daily rule; days before today or past the horizon
   * are `unavailable` (so is every day of a closed account).
   */
  const weekSlots = async (
    slug: string,
    serviceId: string,
    weekStart: string,
  ) => {
    const found = await requireProfile(slug);
    const service = await requireService(found, serviceId);
    const [y = 0, m = 1, d = 1] = weekStart.split("-").map(Number);
    if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() !== 1)
      throw badRequest("La semana tiene que empezar un lunes");
    const today = localDate(now(), found.account.timezone);
    const horizon = addDays(today, BOOKING_HORIZON_DAYS);
    if (addDays(weekStart, 6) < today || weekStart > horizon)
      throw badRequest(
        `Elegí una fecha entre hoy y los próximos ${BOOKING_HORIZON_DAYS} días`,
      );
    const closed = isClosed(found);
    const days = await Promise.all(
      Array.from({ length: 7 }, async (_, i) => {
        const date = addDays(weekStart, i);
        if (closed || date < today || date > horizon)
          return { date, status: "unavailable" as const, slots: [] };
        const { works, slots } = await dayAvailability(
          found,
          service.durationMin,
          date,
        );
        if (!works) return { date, status: "closed" as const, slots };
        return {
          date,
          status: slots.length ? ("open" as const) : ("full" as const),
          slots,
        };
      }),
    );
    return { timezone: found.account.timezone, days };
  };

  const requestCode = async (input: { slug: string; clientPhone: string }) => {
    const found = await requireOpen(input.slug);
    const { professional } = found;
    // No code needed now (the messages may have run out since the page loaded):
    // the page goes straight on instead of waiting for a code never sent.
    if (!(await needsCode(found))) return { codeRequired: false as const };
    const sent = await phoneVerification.requestCode(
      professional.accountId,
      input.clientPhone,
    );
    return { codeRequired: true as const, ...sent };
  };

  const verifyCode = async (input: {
    slug: string;
    clientPhone: string;
    code: string;
  }) => {
    const { professional } = await requireProfile(input.slug);
    return phoneVerification.verifyCode(
      professional.accountId,
      input.clientPhone,
      input.code,
    );
  };

  const create = async (input: {
    slug: string;
    serviceId: string;
    startsAt: Date;
    clientName: string;
    clientPhone: string;
    proofToken?: string;
  }) => {
    const found = await requireOpen(input.slug);
    const codeNeeded = await needsCode(found);
    // A supplied proof is checked even when no code is needed: recovering a
    // committed booking (a lost response) still requires a proven phone.
    const phoneProven =
      (codeNeeded || !!input.proofToken) &&
      (await phoneVerification.isVerified(
        found.professional.accountId,
        input.clientPhone,
        input.proofToken,
      ));
    if (codeNeeded && !phoneProven)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Verificá tu WhatsApp con un código antes de reservar.",
      });
    const service = await requireService(found, input.serviceId);
    const { professional, account } = found;

    const recoverSlotBooking = async () => {
      // A known phone is not proof: bypassed code checks must never reveal a token.
      if (!phoneProven) return null;
      const existing = await repository.findActiveSlotBooking(
        professional.accountId,
        professional.id,
        input.startsAt,
        input.serviceId,
        input.clientPhone,
        now(),
      );
      if (!existing?.accessToken) return null;
      return {
        accessToken: existing.accessToken,
        startsAt: existing.startsAt,
        endsAt: existing.endsAt,
        serviceName: service.name,
        // shortcut: a retried request does not repeat the deposit terms; its /reserva page shows them (T3).
        deposit: null,
      };
    };

    // The client's word is not trusted: the start must be one the engine
    // offers right now, from the same data `slots` reads.
    const date = localDate(input.startsAt, account.timezone);
    assertBookableDate(date, found);
    const free = await freeSlots(found, service.durationMin, date);
    if (!free.some((s) => s.startsAt.getTime() === input.startsAt.getTime())) {
      const existing = await recoverSlotBooking();
      if (existing) return existing;
      throw conflict("Ese horario ya no está disponible. Elegí otro.");
    }
    const current = now();
    const terms = depositTerms({
      professional: found.professional,
      plan: planOf(account, current),
    });
    const locationName = account.locationName?.trim();
    const start = initialState(
      terms,
      account.holdMinutes,
      current,
      input.startsAt,
      locationName?.length ? locationName : professional.name,
    );
    const endsAt = new Date(
      input.startsAt.getTime() + service.durationMin * MS_PER_MIN,
    );
    const accessToken = generateToken();
    try {
      await repository.insertWithPhoneLimit(
        professional.accountId,
        professional.id,
        {
          kind: "appointment",
          ...start,
          ...(start.status === "pending_deposit" ? { createdAt: current } : {}),
          serviceId: service.id,
          price: service.price,
          startsAt: input.startsAt,
          endsAt,
          clientName: input.clientName,
          clientPhone: input.clientPhone,
          locationName: account.locationName,
          locationAddress: account.locationAddress,
          // null = created by the client from the public page (no staff user).
          createdBy: null,
          accessToken,
        },
        current,
        MAX_UPCOMING_PER_PHONE,
      );
    } catch (error) {
      if (error instanceof PhoneLimitError)
        throw badRequest("Ya tenés turnos reservados con este profesional");
      if (exclusionViolation(error) || error instanceof ScheduleConflictError) {
        const existing = await recoverSlotBooking();
        if (existing) return existing;
        throw conflict("Ese horario se acaba de ocupar. Elegí otro.");
      }
      throw error;
    }
    await tellBarber(professional.accountId, professional.id, {
      kind: "booking_created",
      title: "Nuevo turno",
      body: `${input.clientName} · ${service.name} · ${shortWhen(input.startsAt, account.timezone)}`,
      startsAt: input.startsAt,
      timeZone: account.timezone,
    });
    if (start.status === "confirmed")
      await waitlist.onBooked(
        professional.id,
        input.clientPhone,
        professional.accountId,
      );
    return {
      accessToken,
      startsAt: input.startsAt,
      endsAt,
      serviceName: service.name,
      deposit: terms && { ...terms, holdExpiresAt: start.holdExpiresAt },
    };
  };

  type Row = NonNullable<Awaited<ReturnType<typeof repository.findByToken>>>;
  const recordedLateOutcome = (booking: Row["booking"]) => {
    if (!booking.lateProof || !booking.depositProofUploadedAt) return;
    if (booking.status === "expired")
      return booking.holdExpiresAt === null ? "follow_up" : "taken";
    if (ACTIVE.includes(booking.status)) return "reactivated";
  };

  // Blank counts as no alias.
  const liveAlias = (alias: string | null) => {
    const trimmed = alias?.trim();
    return trimmed?.length ? trimmed : null;
  };

  // Explicit view of ONE booking: never the token, the client phone or private IDs.
  const view = (row: Row, status: string) => {
    const { booking: b } = row;
    const current = now();
    const cancellationWindowHours = row.cancellationWindowHours;
    const timedOut =
      status === "pending_deposit" &&
      b.holdExpiresAt !== null &&
      b.holdExpiresAt <= current;
    const isUpcoming =
      ACTIVE.includes(status) && b.startsAt > current && !timedOut;
    const canCancel =
      isUpcoming &&
      b.startsAt.getTime() - current.getTime() >=
        cancellationWindowHours * 3_600_000;
    const lateDeposit =
      b.lateProof && b.depositProofUploadedAt && status === "expired"
        ? recordedLateOutcome(b)
        : b.lateProof &&
            b.depositProofUploadedAt &&
            status === "pending_deposit"
          ? "reactivated"
          : (status === "pending_deposit" || status === "expired") &&
              lateDepositState(b, current) === "expired"
            ? b.startsAt > current
              ? "upload"
              : "closed"
            : undefined;
    return {
      status,
      ...(b.depositProofPublicId ? { hasDepositProof: true } : {}),
      ...(status === "cancelled" && b.depositRejectionReason
        ? { depositRejected: true }
        : {}),
      ...(lateDeposit ? { lateDeposit } : {}),
      deposit:
        (status === "pending_deposit" || lateDeposit === "upload") &&
        b.depositAmount != null
          ? {
              amount: b.depositAmount,
              // The alias stored at booking time; older rows fall back to today's.
              alias: b.depositAlias ?? liveAlias(row.transferAlias),
              holdExpiresAt: b.holdExpiresAt,
              proofUploaded: b.depositProofUploadedAt != null,
              // Lets the page count down against this clock, not the device's.
              serverNow: current,
            }
          : null,
      // Older lazy cleanup stored expired holds as actorless cancellations.
      ...(timedOut ||
      status === "expired" ||
      (status === "cancelled" &&
        b.cancelledAt &&
        !b.cancelledBy &&
        b.holdExpiresAt &&
        b.holdExpiresAt <= current)
        ? { depositExpired: true }
        : {}),
      startsAt: b.startsAt,
      endsAt: b.endsAt,
      clientName: b.clientName,
      locationName: b.locationName,
      locationAddress: b.locationAddress,
      timezone: row.timezone,
      service: row.service,
      professional: row.professional,
      isUpcoming,
      canCancel,
      canReschedule: canCancel && row.service !== null,
      cancellationWindowHours,
      isDemo: isDemoUser(row.professionalClerkUserId),
    };
  };

  const requireByToken = async (token: string) => {
    const row = await repository.findByToken(token);
    if (!row) throw notFound("No encontramos este turno");
    return row;
  };

  const get = async (token: string) => {
    const row = await requireByToken(token);
    return view(row, row.booking.status);
  };
  const openDepositProof = async (token: string) => {
    const { booking } = await requireByToken(token);
    if (!booking.depositProofPublicId)
      throw notFound("No encontramos el comprobante.");
    if (!readDepositProof)
      throw new TRPCError({
        code: "BAD_GATEWAY",
        message: "No pudimos cargar el comprobante.",
      });
    return readDepositProof(booking.depositProofPublicId);
  };

  const noLongerPending = () =>
    new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "Este turno ya no admite comprobantes.",
    });
  const proofAfterStart = () =>
    new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "El turno ya empezó y no admite comprobantes.",
    });

  const destroyProof = async (
    storage: DepositProofStoragePort,
    publicId: string,
  ) => {
    try {
      await storage.destroy(publicId);
    } catch {
      console.error("Deposit proof asset cleanup failed", { publicId });
    }
  };

  const uploadDepositProof = async (
    token: string,
    file: Pick<Blob, "size" | "arrayBuffer">,
  ) => {
    if (!depositProofs)
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "La subida de comprobantes no está configurada.",
      });
    const { bytes, mime } = await readDepositProofFile(file);
    const { booking, timezone } = await requireByToken(token);
    const recorded = recordedLateOutcome(booking);
    if (recorded && booking.status !== "pending_deposit")
      return { ok: true as const, outcome: recorded };
    const { accountId, professionalId, id } = booking;
    const current = now();
    if (booking.startsAt <= current) throw proofAfterStart();
    const late = lateDepositState(booking, current) === "expired";
    if (
      !late &&
      transitionDeposit(depositState(booking), "upload") !== "proof_uploaded"
    )
      throw noLongerPending();

    const suffix = mime === "application/pdf" ? DEPOSIT_PROOF_PDF_SUFFIX : "";
    const uploadId = randomBytes(16).toString("hex") + suffix;
    const publicId = `${depositProofs.folder}/deposit-proofs/${accountId}/${id}/${uploadId}`;
    await depositProofs.upload(publicId, bytes, mime);
    // Only a definite miss is safe to compensate: an interrupted response
    // from the database does not prove the reference failed to commit.
    const scope = { accountId, professionalId, id, token };
    const onTime =
      booking.status === "expired"
        ? null
        : await repository.recordDepositProof(scope, publicId);
    // The deadline may pass while Cloudinary stages the upload.
    const updated = onTime
      ? { ...onTime, outcome: undefined }
      : await repository.recordLateDepositProof(
          scope,
          publicId,
          MAX_UPCOMING_PER_PHONE,
        );
    if (!updated) {
      await destroyProof(depositProofs, publicId);
      // A concurrent upload can win while this asset is staged.
      const current = await repository.findByToken(token);
      const recorded = current && recordedLateOutcome(current.booking);
      if (
        current &&
        recorded &&
        (current.booking.status !== "pending_deposit" ||
          current.booking.startsAt > now())
      )
        return { ok: true as const, outcome: recorded };
      if (booking.startsAt <= now()) throw proofAfterStart();
      throw noLongerPending();
    }

    // A rescheduled booking can still reference the original booking's asset.
    // Delete it only after the replacement ID has committed.
    const { previousPublicId } = updated;
    if (previousPublicId && previousPublicId !== publicId)
      await destroyProof(depositProofs, previousPublicId);

    const client = booking.clientName ?? "Una clienta";
    const { outcome } = updated;
    await tellBarber(accountId, professionalId, {
      kind: "deposit_proof_uploaded",
      title: outcome ? "Seña tardía" : "Nueva seña",
      body:
        outcome === "reactivated"
          ? `${client} mandó la seña tarde, el turno sigue en pie, validala`
          : outcome === "taken"
            ? `${client} transfirió la seña tarde y el lugar ya estaba ocupado`
            : outcome === "follow_up"
              ? `${client} mandó la seña tarde, pero el turno no se reactivó porque alcanzó el límite de turnos. Revisá el comprobante.`
              : outcome === "started"
                ? `${client} mandó la seña cuando el turno ya había empezado. Revisá el comprobante.`
                : `${client} mandó el comprobante de la seña del ${shortWhen(booking.startsAt, timezone)}. Revisá que te haya llegado.`,
      startsAt: booking.startsAt,
      timeZone: timezone,
    });
    // The client sees one "not reactivated" outcome; the professional, why.
    if (outcome === "started")
      return { ok: true as const, outcome: "follow_up" as const };
    return outcome ? { ok: true as const, outcome } : { ok: true as const };
  };

  const assertChangeable = (row: Row) => {
    const current = view(row, row.booking.status);
    if (current.canCancel) return;
    if (current.isUpcoming && current.cancellationWindowHours > 0)
      throw badRequest(
        `Podés cancelar o reprogramar hasta ${current.cancellationWindowHours} h antes del turno. El plazo ya pasó; escribile al profesional.`,
      );
    throw badRequest("Este turno ya no se puede cancelar");
  };

  const cutoff = (row: Row, current: Date) =>
    new Date(current.getTime() + row.cancellationWindowHours * 3_600_000);

  const rescheduleContext = async (token: string) => {
    const row = await requireByToken(token);
    assertChangeable(row);
    if (!row.booking.serviceId)
      throw notFound("Ese servicio no está disponible");
    const found = await requireProfile(row.professional.slug);
    const service = await requireService(found, row.booking.serviceId);
    return { row, found, service, closed: isClosed(found) };
  };

  const canMoveDepositHold = (
    booking: Row["booking"],
    startsAt: Date,
    current: Date,
  ) => {
    if (depositState(booking) !== "pending_deposit") return true;
    return (
      startsAt.getTime() - current.getTime() >=
        MIN_DEPOSIT_BOOKING_LEAD_MIN * MS_PER_MIN &&
      (!booking.holdExpiresAt || startsAt > booking.holdExpiresAt)
    );
  };

  const rescheduleSlots = async (token: string, date: string) => {
    const { row, found, service, closed } = await rescheduleContext(token);
    assertBookableDate(date, found);
    const slots = closed
      ? []
      : await freeSlots(found, service.durationMin, date, row.booking.id);
    const current = now();
    return {
      timezone: row.timezone,
      date,
      slots: slots.filter(({ startsAt }) =>
        canMoveDepositHold(row.booking, startsAt, current),
      ),
    };
  };

  const reschedule = async (input: { token: string; startsAt: Date }) => {
    const { row, found, service, closed } = await rescheduleContext(
      input.token,
    );
    if (closed) throw agendaUnavailableError();
    const { booking } = row;
    if (input.startsAt.getTime() === booking.startsAt.getTime())
      return {
        accessToken: input.token,
        startsAt: booking.startsAt,
        endsAt: booking.endsAt,
        serviceName: service.name,
      };
    const date = localDate(input.startsAt, row.timezone);
    assertBookableDate(date, found);
    const free = await freeSlots(found, service.durationMin, date, booking.id);
    const current = now();
    if (
      !canMoveDepositHold(booking, input.startsAt, current) ||
      !free.some((slot) => slot.startsAt.getTime() === input.startsAt.getTime())
    )
      throw conflict("Ese horario ya no está disponible. Elegí otro.");
    const endsAt = new Date(
      input.startsAt.getTime() + service.durationMin * MS_PER_MIN,
    );
    try {
      await repository.replaceBooking(
        booking.accountId,
        booking.professionalId,
        booking.id,
        {
          kind: "appointment",
          // A new time is not a new deposit: the state and its hold carry over.
          status:
            booking.status === "pending_deposit" ? booking.status : "confirmed",
          holdExpiresAt: booking.holdExpiresAt,
          depositAmount: booking.depositAmount,
          depositAlias: booking.depositAlias,
          depositProofPublicId: booking.depositProofPublicId,
          depositProofUploadedAt: booking.depositProofUploadedAt,
          depositResolvedAt: booking.depositResolvedAt,
          payAtVenue: booking.payAtVenue,
          ...(booking.lateProof ? { lateProof: true } : {}),
          serviceId: service.id,
          // The client keeps the price they booked at.
          price: booking.price ?? service.price,
          startsAt: input.startsAt,
          endsAt,
          clientName: booking.clientName,
          clientPhone: booking.clientPhone,
          locationName: found.account.locationName,
          locationAddress: found.account.locationAddress,
          createdBy: null,
          accessToken: input.token,
        },
        current,
        cutoff(row, current),
      );
    } catch (error) {
      if (exclusionViolation(error) || error instanceof ScheduleConflictError)
        throw conflict("Ese horario se acaba de ocupar. Elegí otro.");
      if (error instanceof BookingChangedError)
        throw conflict(
          "El turno cambió mientras lo reprogramabas. Volvé a cargarlo.",
        );
      throw error;
    }
    await tellBarber(booking.accountId, booking.professionalId, {
      kind: "booking_rescheduled",
      title: "Turno reprogramado",
      body: `${booking.clientName ?? "Un cliente"} · ${service.name} · ${shortWhen(booking.startsAt, row.timezone)} → ${shortWhen(input.startsAt, row.timezone)}`,
      startsAt: input.startsAt,
      timeZone: row.timezone,
    });
    if (booking.status === "confirmed" && booking.clientPhone)
      await waitlist.onBooked(
        booking.professionalId,
        booking.clientPhone,
        booking.accountId,
      );
    // Other bookings can never overlap the old range (the exclusion
    // constraint), so only the new one can still cover it: then nothing freed.
    if (input.startsAt >= booking.endsAt || endsAt <= booking.startsAt)
      await waitlist.onSlotFreed({
        accountId: booking.accountId,
        professionalId: booking.professionalId,
        startsAt: booking.startsAt,
      });
    return {
      accessToken: input.token,
      startsAt: input.startsAt,
      endsAt,
      serviceName: service.name,
    };
  };

  /** Cancelling a cancelled booking is a no-op; started or finished ones are refused. */
  const cancel = async (token: string) => {
    const row = await requireByToken(token);
    if (row.booking.status === "cancelled") return view(row, "cancelled");
    assertChangeable(row);
    const currentTime = now();
    const done = await repository.markCancelledByClient(
      row.booking.accountId,
      row.booking.professionalId,
      row.booking.id,
      currentTime,
      cutoff(row, currentTime),
    );
    if (done) {
      const { booking } = row;
      await tellBarber(booking.accountId, booking.professionalId, {
        kind: "booking_cancelled",
        title: "Turno cancelado",
        body: `${booking.clientName ?? "Un cliente"} canceló ${row.service?.name ?? "su turno"} · ${shortWhen(booking.startsAt, row.timezone)}`,
        startsAt: booking.startsAt,
        timeZone: row.timezone,
      });
      await waitlist.onSlotFreed({
        accountId: booking.accountId,
        professionalId: booking.professionalId,
        startsAt: booking.startsAt,
      });
      return view(row, "cancelled");
    }
    // Lost a race: a concurrent cancel is the same outcome, anything else a refusal.
    const current = await requireByToken(token);
    if (current.booking.status === "cancelled")
      return view(current, "cancelled");
    throw badRequest("Este turno ya no se puede cancelar");
  };

  /** Active barbers' public links, for the sitemap (the demo is not a real barber). */
  const activeSlugs = async () =>
    (await repository.listActiveSlugs())
      .filter((row) => !isDemoUser(row.clerkUserId))
      .map((row) => row.slug);

  return {
    activeSlugs,
    profile,
    slots,
    weekSlots,
    requestCode,
    verifyCode,
    create,
    get,
    openDepositProof,
    uploadDepositProof,
    cancel,
    rescheduleSlots,
    reschedule,
  };
};
export type PublicBookingService = ReturnType<
  typeof createPublicBookingService
>;
