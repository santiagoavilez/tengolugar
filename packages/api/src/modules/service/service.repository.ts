import type { db as DbClient } from "@acme/db";
import { and, asc, eq, ProfessionalService, Service } from "@acme/db";

type DbType = typeof DbClient;

// EVERY query is filtered by tenantId: an id from another tenant is "not found".
export const createServiceRepository = (db: DbType) => {
  const list = (tenantId: string) =>
    db.query.Service.findMany({
      where: eq(Service.tenantId, tenantId),
      orderBy: asc(Service.name),
    });

  const findById = async (tenantId: string, id: string) =>
    (await db.query.Service.findFirst({
      where: and(eq(Service.tenantId, tenantId), eq(Service.id, id)),
    })) ?? null;

  const insert = async (
    tenantId: string,
    data: Omit<typeof Service.$inferInsert, "tenantId">,
  ) => {
    const [row] = await db
      .insert(Service)
      .values({ ...data, tenantId })
      .returning();
    return row ?? null;
  };

  const update = async (
    tenantId: string,
    id: string,
    data: Partial<Omit<typeof Service.$inferInsert, "tenantId" | "id">>,
  ) => {
    const [row] = await db
      .update(Service)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(Service.tenantId, tenantId), eq(Service.id, id)))
      .returning();
    return row ?? null;
  };

  const upsertOffering = async (
    tenantId: string,
    data: {
      professionalId: string;
      serviceId: string;
      durationMin: number;
      price: number;
    },
  ) => {
    const [row] = await db
      .insert(ProfessionalService)
      .values({ ...data, tenantId })
      .onConflictDoUpdate({
        target: [
          ProfessionalService.professionalId,
          ProfessionalService.serviceId,
        ],
        set: {
          durationMin: data.durationMin,
          price: data.price,
          updatedAt: new Date(),
        },
        // Defense in depth: never overwrite a row owned by another tenant.
        setWhere: eq(ProfessionalService.tenantId, tenantId),
      })
      .returning();
    return row ?? null;
  };

  const removeOffering = async (
    tenantId: string,
    professionalId: string,
    serviceId: string,
  ) => {
    const rows = await db
      .delete(ProfessionalService)
      .where(
        and(
          eq(ProfessionalService.tenantId, tenantId),
          eq(ProfessionalService.professionalId, professionalId),
          eq(ProfessionalService.serviceId, serviceId),
        ),
      )
      .returning({ id: ProfessionalService.id });
    return rows.length > 0;
  };

  const listOfferingsByService = (tenantId: string, serviceId: string) =>
    db.query.ProfessionalService.findMany({
      where: and(
        eq(ProfessionalService.tenantId, tenantId),
        eq(ProfessionalService.serviceId, serviceId),
      ),
    });

  const listOfferingsByProfessional = (
    tenantId: string,
    professionalId: string,
  ) =>
    db.query.ProfessionalService.findMany({
      where: and(
        eq(ProfessionalService.tenantId, tenantId),
        eq(ProfessionalService.professionalId, professionalId),
      ),
    });

  return {
    list,
    findById,
    insert,
    update,
    upsertOffering,
    removeOffering,
    listOfferingsByService,
    listOfferingsByProfessional,
  };
};
export type ServiceRepository = ReturnType<typeof createServiceRepository>;
