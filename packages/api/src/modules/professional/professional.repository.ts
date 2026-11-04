import type { db as DbClient } from "@acme/db";
import { and, asc, eq, Professional } from "@acme/db";

type DbType = typeof DbClient;

// EVERY query is filtered by tenantId: an id from another tenant is "not found".
export const createProfessionalRepository = (db: DbType) => {
  const list = (tenantId: string) =>
    db.query.Professional.findMany({
      where: eq(Professional.tenantId, tenantId),
      orderBy: asc(Professional.name),
    });

  const findById = async (tenantId: string, id: string) =>
    (await db.query.Professional.findFirst({
      where: and(eq(Professional.tenantId, tenantId), eq(Professional.id, id)),
    })) ?? null;

  const findByClerkUserId = async (tenantId: string, clerkUserId: string) =>
    (await db.query.Professional.findFirst({
      where: and(
        eq(Professional.tenantId, tenantId),
        eq(Professional.clerkUserId, clerkUserId),
      ),
    })) ?? null;

  const insert = async (
    tenantId: string,
    data: Omit<typeof Professional.$inferInsert, "tenantId">,
  ) => {
    const [row] = await db
      .insert(Professional)
      .values({ ...data, tenantId })
      .returning();
    return row ?? null;
  };

  const update = async (
    tenantId: string,
    id: string,
    data: Partial<Omit<typeof Professional.$inferInsert, "tenantId" | "id">>,
  ) => {
    const [row] = await db
      .update(Professional)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(Professional.tenantId, tenantId), eq(Professional.id, id)))
      .returning();
    return row ?? null;
  };

  return { list, findById, findByClerkUserId, insert, update };
};
export type ProfessionalRepository = ReturnType<
  typeof createProfessionalRepository
>;
