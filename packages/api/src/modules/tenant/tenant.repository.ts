import type { db as DbClient } from "@acme/db";
import { eq, Tenant } from "@acme/db";

type DbType = typeof DbClient;

export const createTenantRepository = (db: DbType) => {
  const findByOrgId = async (clerkOrgId: string) =>
    (await db.query.Tenant.findFirst({
      where: eq(Tenant.clerkOrgId, clerkOrgId),
    })) ?? null;

  const insert = async (data: typeof Tenant.$inferInsert) => {
    const [row] = await db.insert(Tenant).values(data).returning();
    return row ?? null;
  };

  const update = async (
    clerkOrgId: string,
    data: Partial<typeof Tenant.$inferInsert>,
  ) => {
    const [row] = await db
      .update(Tenant)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(Tenant.clerkOrgId, clerkOrgId))
      .returning();
    return row ?? null;
  };

  return { findByOrgId, insert, update };
};
export type TenantRepository = ReturnType<typeof createTenantRepository>;
