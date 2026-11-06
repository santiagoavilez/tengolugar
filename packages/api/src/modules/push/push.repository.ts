import type { db as DbClient } from "@acme/db";
import { and, eq, PushSubscription } from "@acme/db";

type DbType = typeof DbClient;

export interface DeviceInput {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
}

// Every query is scoped by accountId AND professionalId, except the upsert's
// conflict target: the endpoint is unique, so the same browser subscribing as
// another barber moves the row instead of duplicating it. Only the same
// browser can: the move requires the row's own keys, so knowing an endpoint
// URL is not enough to take a device over.
export const createPushRepository = (db: DbType) => {
  const owned = (accountId: string, professionalId: string) =>
    and(
      eq(PushSubscription.accountId, accountId),
      eq(PushSubscription.professionalId, professionalId),
    );

  const upsert = async (
    accountId: string,
    professionalId: string,
    device: DeviceInput,
  ) => {
    const values = {
      accountId,
      professionalId,
      p256dh: device.p256dh,
      auth: device.auth,
      userAgent: device.userAgent ?? null,
      isActive: true,
    };
    const saved = await db
      .insert(PushSubscription)
      .values({ ...values, endpoint: device.endpoint })
      .onConflictDoUpdate({
        target: PushSubscription.endpoint,
        set: { ...values, updatedAt: new Date() },
        setWhere: and(
          eq(PushSubscription.p256dh, device.p256dh),
          eq(PushSubscription.auth, device.auth),
        ),
      })
      .returning({ id: PushSubscription.id });
    // false = the endpoint is held with other keys and was left untouched.
    return saved.length > 0;
  };

  const deactivate = async (
    accountId: string,
    professionalId: string,
    endpoint: string,
  ) => {
    await db
      .update(PushSubscription)
      .set({ isActive: false })
      .where(
        and(
          owned(accountId, professionalId),
          eq(PushSubscription.endpoint, endpoint),
        ),
      );
  };

  const listActive = (accountId: string, professionalId: string) =>
    db
      .select({
        endpoint: PushSubscription.endpoint,
        p256dh: PushSubscription.p256dh,
        auth: PushSubscription.auth,
      })
      .from(PushSubscription)
      .where(
        and(
          owned(accountId, professionalId),
          eq(PushSubscription.isActive, true),
        ),
      );

  return { upsert, deactivate, listActive };
};
export type PushRepository = ReturnType<typeof createPushRepository>;
