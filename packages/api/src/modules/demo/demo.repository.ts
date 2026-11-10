import { randomBytes } from "node:crypto";

import type { db as DbClient } from "@acme/db";
import {
  Account,
  Booking,
  eq,
  inArray,
  Notification,
  Professional,
  PushSubscription,
  ScheduleException,
  Service,
  WaitlistEntry,
  WaitlistNotice,
  WeeklySchedule,
} from "@acme/db";

import type { DemoSeed } from "./demo-seed";

type DbType = typeof DbClient;

/** Thrown when the demo slug belongs to a real barber: never overwrite them. */
export class DemoSlugTakenError extends Error {}

export const createDemoRepository = (db: DbType) => {
  /**
   * Deletes the demo user's account with everything in it and writes `seed`
   * again, in one transaction (FKs are RESTRICT: children first).
   */
  const replaceDemoAccount = (clerkUserId: string, seed: DemoSeed) =>
    db.transaction(async (tx) => {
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
      if (ids.length > 0)
        for (const table of [
          WaitlistNotice,
          WaitlistEntry,
          Notification,
          PushSubscription,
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
    });

  /** Whether the demo user already has its seeded account. */
  const hasDemoAccount = async (clerkUserId: string) => {
    const found = await db.query.Account.findFirst({
      where: eq(Account.ownerClerkUserId, clerkUserId),
      columns: { id: true },
    });
    return !!found;
  };

  return { replaceDemoAccount, hasDemoAccount };
};

export type DemoRepository = ReturnType<typeof createDemoRepository>;
