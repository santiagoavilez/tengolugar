import type { z } from "zod";
import { TRPCError } from "@trpc/server";

import type {
  CreateProfessionalServiceSchema,
  CreateServiceSchema,
  ListOfferingsSchema,
  RemoveOfferingSchema,
  UpdateServiceSchema,
} from "@acme/db";

import type { TenantPort } from "../tenant/tenant.service";
import type { ServiceRepository } from "./service.repository";

/** Lets this module verify a barber belongs to the tenant without owning that table. */
export interface ProfessionalPort {
  findById(tenantId: string, id: string): Promise<{ id: string } | null>;
}

export interface ServiceServiceDeps {
  repository: ServiceRepository;
  tenantPort: TenantPort;
  professionalPort: ProfessionalPort;
}

const notFound = (what: string) =>
  new TRPCError({ code: "NOT_FOUND", message: `${what} no encontrado` });

export const createServiceService = ({
  repository,
  tenantPort,
  professionalPort,
}: ServiceServiceDeps) => {
  const list = async (orgId: string) =>
    repository.list(await tenantPort.resolveTenantId(orgId));

  const create = async (
    orgId: string,
    input: z.infer<typeof CreateServiceSchema>,
  ) => repository.insert(await tenantPort.resolveTenantId(orgId), input);

  const update = async (
    orgId: string,
    id: string,
    input: z.infer<typeof UpdateServiceSchema>,
  ) => {
    const row = await repository.update(
      await tenantPort.resolveTenantId(orgId),
      id,
      input,
    );
    if (!row) throw notFound("Servicio");
    return row;
  };

  // Soft delete: bookings keep referencing the service.
  const setActive = (orgId: string, id: string, isActive: boolean) =>
    update(orgId, id, { isActive });

  const setOffering = async (
    orgId: string,
    input: z.infer<typeof CreateProfessionalServiceSchema>,
  ) => {
    const tenantId = await tenantPort.resolveTenantId(orgId);
    const [professional, service] = await Promise.all([
      professionalPort.findById(tenantId, input.professionalId),
      repository.findById(tenantId, input.serviceId),
    ]);
    if (!professional) throw notFound("Barbero");
    if (!service) throw notFound("Servicio");
    return repository.upsertOffering(tenantId, input);
  };

  const removeOffering = async (
    orgId: string,
    input: z.infer<typeof RemoveOfferingSchema>,
  ) => {
    const removed = await repository.removeOffering(
      await tenantPort.resolveTenantId(orgId),
      input.professionalId,
      input.serviceId,
    );
    if (!removed) throw notFound("Servicio del barbero");
  };

  const listOfferings = async (
    orgId: string,
    input: z.infer<typeof ListOfferingsSchema>,
  ) => {
    const tenantId = await tenantPort.resolveTenantId(orgId);
    if (input.serviceId) {
      return repository.listOfferingsByService(tenantId, input.serviceId);
    }
    return repository.listOfferingsByProfessional(
      tenantId,
      input.professionalId ?? "",
    );
  };

  return {
    list,
    create,
    update,
    setActive,
    setOffering,
    removeOffering,
    listOfferings,
  };
};
export type ServiceService = ReturnType<typeof createServiceService>;
