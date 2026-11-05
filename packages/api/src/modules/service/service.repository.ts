import type { db as DbClient } from "@acme/db";
import { and, asc, eq, Service } from "@acme/db";

type DbType = typeof DbClient;
type ServiceData = Partial<
  Omit<typeof Service.$inferInsert, "id" | "accountId" | "professionalId">
>;

// EVERY query is filtered by accountId AND professionalId (both from ctx):
// a service owned by another barber is simply "not found".
export const createServiceRepository = (db: DbType) => {
  const owned = (accountId: string, professionalId: string) =>
    and(
      eq(Service.accountId, accountId),
      eq(Service.professionalId, professionalId),
    );

  const list = (accountId: string, professionalId: string) =>
    db.query.Service.findMany({
      where: owned(accountId, professionalId),
      orderBy: asc(Service.name),
    });

  const insert = async (
    accountId: string,
    professionalId: string,
    data: ServiceData & { name: string; durationMin: number; price: number },
  ) => {
    const [row] = await db
      .insert(Service)
      .values({ ...data, accountId, professionalId })
      .returning();
    if (!row) throw new Error("Service insert returned no row");
    return row;
  };

  const update = async (
    accountId: string,
    professionalId: string,
    id: string,
    data: ServiceData,
  ) => {
    const [row] = await db
      .update(Service)
      .set({ ...data, updatedAt: new Date() })
      .where(and(owned(accountId, professionalId), eq(Service.id, id)))
      .returning();
    return row ?? null;
  };

  return { list, insert, update };
};
export type ServiceRepository = ReturnType<typeof createServiceRepository>;
