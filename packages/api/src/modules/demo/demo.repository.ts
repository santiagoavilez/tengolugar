import { randomBytes } from "node:crypto";

import type { db as DbClient } from "@acme/db";
import {
  Account,
  and,
  Booking,
  ClientNote,
  eq,
  inArray,
  ne,
  Notification,
  PhoneVerificationCode,
  PhoneVerificationProof,
  Professional,
  ProfessionalPhoto,
  PushSubscription,
  ScheduleException,
  Service,
  sql,
  WaitlistEntry,
  WaitlistNotice,
  WeeklySchedule,
} from "@acme/db";

import type { DemoSeed } from "./demo-seed";

type DbType = typeof DbClient;
type DbTransaction = Parameters<Parameters<DbType["transaction"]>[0]>[0];

/** Thrown when the demo slug belongs to a real barber, or the demo user owns a real one: never overwrite them. */
export class DemoSlugTakenError extends Error {}

export const createDemoRepository = (db: DbType) => {
  /**
   * Deletes the demo user's account with everything in it and writes `seed`
   * again, in one transaction (FKs are RESTRICT: children first).
   */
  const writeDemoAccount = async (
    tx: DbTransaction,
    clerkUserId: string,
    seed: DemoSeed,
  ) => {
    const owner = await tx.query.Professional.findFirst({
      where: eq(Professional.slug, seed.professional.slug),
      columns: { clerkUserId: true },
    });
    if (owner && owner.clerkUserId !== clerkUserId)
      throw new DemoSlugTakenError(
        `slug "${seed.professional.slug}" belongs to another user`,
      );

    const old = await tx
      .select({ id: Account.id })
      .from(Account)
      .where(eq(Account.ownerClerkUserId, clerkUserId));
    const ids = old.map((a) => a.id);
    // A mis-set DEMO_CLERK_USER_ID must never wipe a real barber's account.
    if (ids.length > 0) {
      const real = await tx
        .select({ id: Professional.id })
        .from(Professional)
        .where(
          and(
            inArray(Professional.accountId, ids),
            ne(Professional.slug, seed.professional.slug),
          ),
        )
        .limit(1);
      if (real.length > 0)
        throw new DemoSlugTakenError("the demo user owns a non-demo barber");
    }
    if (ids.length > 0)
      for (const table of [
        PhoneVerificationCode,
        PhoneVerificationProof,
        WaitlistNotice,
        WaitlistEntry,
        Notification,
        PushSubscription,
        ProfessionalPhoto,
        ClientNote,
        Booking,
        ScheduleException,
        WeeklySchedule,
        Service,
        Professional,
      ])
        await tx.delete(table).where(inArray(table.accountId, ids));
    if (ids.length > 0)
      await tx.delete(Account).where(inArray(Account.id, ids));

    const [account] = await tx
      .insert(Account)
      .values({
        kind: "individual",
        ownerClerkUserId: clerkUserId,
        ...seed.account,
      })
      .returning({ id: Account.id });
    if (!account) throw new Error("demo account insert returned nothing");
    const accountId = account.id;

    const [professional] = await tx
      .insert(Professional)
      .values({ accountId, clerkUserId, ...seed.professional })
      .returning({ id: Professional.id });
    if (!professional)
      throw new Error("demo professional insert returned nothing");
    const professionalId = professional.id;
    const owned = { accountId, professionalId };

    const services = await tx
      .insert(Service)
      .values(seed.services.map((s) => ({ ...owned, ...s })))
      .returning({ id: Service.id });
    await tx
      .insert(WeeklySchedule)
      .values(seed.weekly.map((w) => ({ ...owned, ...w })));
    await tx
      .insert(ScheduleException)
      .values(seed.exceptions.map((e) => ({ ...owned, ...e })));
    await tx.insert(Booking).values(
      seed.bookings.map(({ serviceIndex, ...b }) => ({
        ...owned,
        ...b,
        serviceId:
          serviceIndex === null ? null : (services[serviceIndex]?.id ?? null),
        locationName: seed.account.locationName,
        locationAddress: seed.account.locationAddress,
        accessToken:
          b.kind === "appointment"
            ? randomBytes(32).toString("base64url")
            : null,
        createdBy: b.kind === "block" ? clerkUserId : null,
      })),
    );
    await tx
      .insert(WaitlistEntry)
      .values(seed.waitlist.map((w) => ({ ...owned, ...w })));
    await tx.insert(Notification).values(
      seed.notifications.map((n) => ({
        ...owned,
        kind: "booking_created" as const,
        ...n,
      })),
    );

    return { accountId, bookings: seed.bookings.length };
  };

  const replaceDemoAccount = (clerkUserId: string, seed: DemoSeed) =>
    db.transaction((tx) => writeDemoAccount(tx, clerkUserId, seed));

  /** First-entry seed is serialized per demo user and checked inside the lock. */
  const seedDemoAccountIfMissing = (clerkUserId: string, seed: DemoSeed) =>
    db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${clerkUserId}))`,
      );
      const found = await tx.query.Account.findFirst({
        where: eq(Account.ownerClerkUserId, clerkUserId),
        columns: { id: true },
      });
      if (found) return { seeded: false as const };
      return {
        seeded: true as const,
        ...(await writeDemoAccount(tx, clerkUserId, seed)),
      };
    });

  return { replaceDemoAccount, seedDemoAccountIfMissing };
};

export type DemoRepository = ReturnType<typeof createDemoRepository>;
