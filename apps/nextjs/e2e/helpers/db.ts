import { createHash, randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import pg from "pg";

import { E2E_DATABASE_URL } from "../test-config";

/**
 * Deletes every app row owned by one Clerk user (the e2e user) so a spec can
 * see the onboarding fresh. Scoped to that account only; children go first
 * because their FKs to `account` are ON DELETE RESTRICT.
 */
export const resetUserData = async (clerkUserId: string): Promise<void> => {
  const client = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    await client.query("begin");
    const { rows } = await client.query<{ id: string }>(
      "select id from account where owner_clerk_user_id = $1",
      [clerkUserId],
    );
    for (const { id } of rows) {
      for (const table of [
        "phone_verification_code",
        "phone_verification_proof",
        "client_note",
        "waitlist_notice",
        "waitlist_entry",
        "notification",
        "booking",
        "schedule_exception",
        "weekly_schedule",
        "service",
        "professional_photo",
        "photo_deletion",
        "professional",
      ]) {
        await client.query(`delete from ${table} where account_id = $1`, [id]);
      }
      await client.query("delete from account where id = $1", [id]);
    }
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
};

/**
 * Gives the e2e user an onboarded individual account (account + professional)
 * without clicking through the wizard, which onboarding.spec.ts already covers.
 * Resets first, so it only ever touches that one user's rows.
 */
export const seedOnboardedBarber = async (
  clerkUserId: string,
): Promise<void> => {
  await resetUserData(clerkUserId);
  const client = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    await client.query("begin");
    const { rows } = await client.query<{ id: string }>(
      `insert into account (kind, name, owner_clerk_user_id)
       values ('individual', 'Manuel Pérez', $1) returning id`,
      [clerkUserId],
    );
    await client.query(
      `insert into professional (account_id, clerk_user_id, slug, name)
       values ($1, $2, 'e2e-manuel', 'Manuel Pérez')`,
      [rows[0]?.id, clerkUserId],
    );
    await client.query("commit");
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    await client.end();
  }
};

const withClient = async <T>(fn: (c: pg.Client) => Promise<T>): Promise<T> => {
  const client = new pg.Client({ connectionString: E2E_DATABASE_URL });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
};

/** account + professional ids of the e2e user, or an error when not seeded. */
const findOwner = async (client: pg.Client, clerkUserId: string) => {
  const { rows } = await client.query<{ account_id: string; id: string }>(
    `select p.account_id, p.id from professional p
     join account a on a.id = p.account_id
     where a.owner_clerk_user_id = $1`,
    [clerkUserId],
  );
  const row = rows[0];
  if (!row) throw new Error("seedOnboardedBarber must run first");
  return { accountId: row.account_id, professionalId: row.id };
};

/** A real, tenant-scoped proof; booking e2e never depends on a paid Meta message. */
export const seedPublicPhoneProof = async (
  page: Page,
  clerkUserId: string,
  phone: string,
) => {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + 90 * 86_400_000;
  await withClient(async (client) => {
    const { accountId, professionalId } = await findOwner(client, clerkUserId);
    const { rows } = await client.query<{ slug: string }>(
      "select slug from professional where account_id = $1 and id = $2",
      [accountId, professionalId],
    );
    const slug = rows[0]?.slug;
    if (!slug) throw new Error("seedPublicPhoneProof: missing barber");
    await client.query(
      "insert into phone_verification_proof (account_id, phone, token_hash, expires_at) values ($1, $2, $3, $4)",
      [
        accountId,
        phone,
        createHash("sha256").update(token).digest("hex"),
        new Date(expiresAt),
      ],
    );
    await page.addInitScript(
      (proof) => {
        localStorage.setItem("turno:phone-proofs", JSON.stringify([proof]));
      },
      { slug, phone, token, expiresAt },
    );
  });
};

/** An active service for the e2e user's barber (after seedOnboardedBarber). */
export const seedService = async (
  clerkUserId: string,
  service: { name: string; durationMin: number; price: number },
): Promise<void> =>
  withClient(async (client) => {
    const { accountId, professionalId } = await findOwner(client, clerkUserId);
    await client.query(
      `insert into service (account_id, professional_id, name, duration_min, price)
       values ($1, $2, $3, $4, $5)`,
      [
        accountId,
        professionalId,
        service.name,
        service.durationMin,
        service.price,
      ],
    );
  });

/**
 * Opens the e2e barber every day of the week, 09:00-13:00 and 16:00-20:00
 * (after seedOnboardedBarber). Every weekday on purpose: a spec can then look
 * at today or at any other date without depending on the weekday it runs on.
 */
export const seedWeeklySchedule = async (clerkUserId: string): Promise<void> =>
  withClient(async (client) => {
    const { accountId, professionalId } = await findOwner(client, clerkUserId);
    for (let day = 0; day <= 6; day++) {
      for (const [start, end] of [
        [540, 780],
        [960, 1200],
      ]) {
        await client.query(
          `insert into weekly_schedule (account_id, professional_id, day_of_week, start_minute, end_minute)
           values ($1, $2, $3, $4, $5)`,
          [accountId, professionalId, day, start, end],
        );
      }
    }
  });

/** Public-page details of the e2e barber (after seedOnboardedBarber). */
export const seedProfileDetails = async (
  clerkUserId: string,
  details: {
    whatsapp: string;
    bio: string;
    locationName: string;
    locationAddress: string;
    city?: string;
    province?: string;
  },
): Promise<void> =>
  withClient(async (client) => {
    const { accountId, professionalId } = await findOwner(client, clerkUserId);
    await client.query(
      "update professional set whatsapp = $1, bio = $2 where id = $3",
      [details.whatsapp, details.bio, professionalId],
    );
    await client.query(
      "update account set location_name = $1, location_address = $2, city = $3, province = $4 where id = $5",
      [
        details.locationName,
        details.locationAddress,
        details.city ?? null,
        details.province ?? null,
        accountId,
      ],
    );
  });

/** A manual block of the e2e barber, as if they blocked it from the agenda. */
export const seedBlock = async (
  clerkUserId: string,
  block: { startsAt: string; endsAt: string; note: string },
): Promise<void> =>
  withClient(async (client) => {
    const { accountId, professionalId } = await findOwner(client, clerkUserId);
    await client.query(
      `insert into booking (account_id, professional_id, kind, status, starts_at, ends_at, note)
       values ($1, $2, 'block', 'confirmed', $3, $4, $5)`,
      [accountId, professionalId, block.startsAt, block.endsAt, block.note],
    );
  });

/** A break (schedule exception) of the e2e barber, as if set in Horarios. */
export const seedBreak = async (
  clerkUserId: string,
  range: { startsAt: string; endsAt: string },
): Promise<void> =>
  withClient(async (client) => {
    const { accountId, professionalId } = await findOwner(client, clerkUserId);
    await client.query(
      `insert into schedule_exception (account_id, professional_id, kind, starts_at, ends_at)
       values ($1, $2, 'break', $3, $4)`,
      [accountId, professionalId, range.startsAt, range.endsAt],
    );
  });

/**
 * An appointment of the e2e barber with their first service (after
 * seedService), booked `createdAt`. Returns its id.
 */
export const seedAppointment = async (
  clerkUserId: string,
  appointment: {
    startsAt: string;
    endsAt: string;
    createdAt: string;
    clientName: string;
    clientPhone?: string;
    /** The private link's token, for specs that open `/reserva/{token}`. */
    accessToken?: string;
  },
): Promise<string> =>
  withClient(async (client) => {
    const { accountId, professionalId } = await findOwner(client, clerkUserId);
    const { rows } = await client.query<{ id: string }>(
      `insert into booking (account_id, professional_id, service_id, kind, status, starts_at, ends_at, client_name, created_at, client_phone, access_token)
       select $1, $2, s.id, 'appointment', 'confirmed', $3, $4, $5, $6, $7, $8
       from service s where s.professional_id = $2 order by s.created_at limit 1
       returning id`,
      [
        accountId,
        professionalId,
        appointment.startsAt,
        appointment.endsAt,
        appointment.clientName,
        appointment.createdAt,
        appointment.clientPhone ?? null,
        appointment.accessToken ?? null,
      ],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error("seedAppointment: seed a service first");
    return id;
  });

/** Status, attendance and reminder of one booking, as stored. */
export const readBooking = async (id: string) =>
  withClient(async (client) => {
    const { rows } = await client.query<{
      status: string;
      attendance_marked_at: Date | null;
      reminder_sent_at: Date | null;
      reminder_channel: string | null;
      pay_at_venue: boolean;
      late_proof: boolean;
    }>(
      "select status, attendance_marked_at, reminder_sent_at, reminder_channel, pay_at_venue, late_proof from booking where id = $1",
      [id],
    );
    return rows[0] ?? null;
  });

/** Sets the stored photo of the e2e barber (after seedOnboardedBarber). */
export const seedPhoto = async (
  clerkUserId: string,
  photoPublicId: string,
): Promise<void> =>
  withClient(async (client) => {
    const { professionalId } = await findOwner(client, clerkUserId);
    await client.query(
      "update professional set photo_public_id = $1 where id = $2",
      [photoPublicId, professionalId],
    );
  });

/** Gallery photos of the e2e barber, oldest first (after seedOnboardedBarber). */
export const seedGallery = async (
  clerkUserId: string,
  publicIds: string[],
): Promise<void> =>
  withClient(async (client) => {
    const { accountId, professionalId } = await findOwner(client, clerkUserId);
    for (const [i, publicId] of publicIds.entries()) {
      await client.query(
        `insert into professional_photo (account_id, professional_id, public_id, created_at)
         values ($1, $2, $3, now() - make_interval(mins => $4))`,
        [accountId, professionalId, publicId, publicIds.length - i],
      );
    }
  });

/** Public ids of the e2e barber's gallery, straight from the DB. */
export const readGallery = async (clerkUserId: string) =>
  withClient(async (client) => {
    const { professionalId } = await findOwner(client, clerkUserId);
    const { rows } = await client.query<{ public_id: string }>(
      "select public_id from professional_photo where professional_id = $1",
      [professionalId],
    );
    return rows.map((r) => r.public_id).sort();
  });

/** What the profile edit persisted for the e2e barber, straight from the DB. */
export const readProfile = async (clerkUserId: string) =>
  withClient(async (client) => {
    const { rows } = await client.query<{
      account_name: string;
      location_name: string | null;
      location_address: string | null;
      city: string | null;
      province: string | null;
      name: string;
      slug: string;
      whatsapp: string | null;
      bio: string | null;
      photo_public_id: string | null;
    }>(
      `select a.name as account_name, a.location_name, a.location_address, a.city, a.province,
              p.name, p.slug, p.whatsapp, p.bio, p.photo_public_id
       from professional p join account a on a.id = p.account_id
       where a.owner_clerk_user_id = $1`,
      [clerkUserId],
    );
    if (!rows[0]) throw new Error("seedOnboardedBarber must run first");
    return rows[0];
  });

/** The e2e barber's waitlist entries, with the channels they were told by. */
export const readWaitlist = async (clerkUserId: string) =>
  withClient(async (client) => {
    const { professionalId } = await findOwner(client, clerkUserId);
    const { rows } = await client.query<{
      client_name: string;
      client_phone: string;
      preferred_date: string | null;
      preferred_band: string;
      status: string;
      channels: string[];
    }>(
      `select e.client_name, e.client_phone, e.preferred_date::text as preferred_date,
              e.preferred_band, e.status,
              coalesce(array_agg(n.channel::text) filter (where n.id is not null), '{}') as channels
       from waitlist_entry e left join waitlist_notice n on n.entry_id = e.id
       where e.professional_id = $1
       group by e.id order by e.created_at`,
      [professionalId],
    );
    return rows;
  });

/** The e2e barber's services and weekly hours, straight from the DB. */
export const readCatalog = async (clerkUserId: string) =>
  withClient(async (client) => {
    const { professionalId } = await findOwner(client, clerkUserId);
    const services = await client.query<{
      name: string;
      duration_min: number;
      price: number;
    }>(
      "select name, duration_min, price from service where professional_id = $1",
      [professionalId],
    );
    const hours = await client.query<{
      day_of_week: number;
      start_minute: number;
      end_minute: number;
    }>(
      `select day_of_week, start_minute, end_minute from weekly_schedule
       where professional_id = $1 order by day_of_week`,
      [professionalId],
    );
    return { services: services.rows, hours: hours.rows };
  });

/** Turns the deposit on for the e2e barber (after seedOnboardedBarber). */
export const seedDeposit = async (
  clerkUserId: string,
  deposit: { amount: number; alias: string },
): Promise<void> =>
  withClient(async (client) => {
    const { professionalId } = await findOwner(client, clerkUserId);
    await client.query(
      "update professional set deposit_mode = 'transfer', deposit_amount = $1, transfer_alias = $2 where id = $3",
      [deposit.amount, deposit.alias, professionalId],
    );
  });

/**
 * Stores a receipt on the booking behind a private-link token, as a successful
 * upload does (the e2e server has fake Cloudinary credentials, so the real
 * upload cannot run; `POST /api/deposit-proof` has its own route tests).
 * Returns the booking id.
 */
export const seedDepositProof = async (
  token: string,
  late = false,
): Promise<string> =>
  withClient(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `update booking set deposit_proof_public_id = 'e2e/deposit-proofs/receipt', deposit_proof_uploaded_at = now(), hold_expires_at = null,
        late_proof = $2, status = 'pending_deposit'
       where access_token = $1 and (status = 'pending_deposit' or ($2 and status = 'expired')) returning id`,
      [token, late],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error("seedDepositProof: no pending booking for token");
    return id;
  });

export const seedDepositHold = async (
  clerkUserId: string,
  startsAt: Date,
  holdExpiresAt: Date,
  clientName: string,
) =>
  withClient(async (client) => {
    const { accountId, professionalId } = await findOwner(client, clerkUserId);
    const token = randomBytes(32).toString("base64url");
    const { rows } = await client.query<{ id: string }>(
      `insert into booking (account_id, professional_id, service_id, kind, status, starts_at, ends_at, client_name, client_phone, access_token, deposit_amount, hold_expires_at)
       select $1, $2, s.id, 'appointment', 'pending_deposit', $3, $3::timestamptz + interval '30 minutes', $4, '5492984111222', $5, 2000, $6
       from service s where s.account_id = $1 and s.professional_id = $2 order by s.created_at limit 1 returning id`,
      [accountId, professionalId, startsAt, clientName, token, holdExpiresAt],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error("seedDepositHold: seed a service first");
    return { id, token };
  });

export const seedNearTermSchedule = async (
  clerkUserId: string,
  date: string,
  startMinute: number,
) =>
  withClient(async (client) => {
    const { accountId, professionalId } = await findOwner(client, clerkUserId);
    const day = new Date(`${date}T00:00:00Z`).getUTCDay();
    await client.query("update account set slot_step_min = 5 where id = $1", [
      accountId,
    ]);
    await client.query(
      "update professional set min_lead_minutes = 0 where account_id = $1 and id = $2",
      [accountId, professionalId],
    );
    await client.query(
      "insert into weekly_schedule (account_id, professional_id, day_of_week, start_minute, end_minute) values ($1, $2, $3, $4, $5)",
      [accountId, professionalId, day, startMinute, startMinute + 5],
    );
  });

/**
 * Clears the e2e database's public-booking IP counters (`bookingCreate:<ip>`,
 * 5 per hour) so a scenario that books through the page does not depend on how
 * many times the suite ran this hour. Test setup only: production limits are
 * never touched, and the e2e database holds no other visitor's counters.
 */
export const resetBookingRateLimit = async (): Promise<void> =>
  withClient(async (client) => {
    await client.query(
      "delete from rate_limit where key like 'bookingCreate:%'",
    );
  });
