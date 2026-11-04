import type { z } from "zod";
import { TRPCError } from "@trpc/server";

import type { CreateServiceSchema, UpdateServiceSchema } from "@acme/db";

import type { ServiceRepository } from "./service.repository";

export interface ServiceServiceDeps {
  repository: ServiceRepository;
}

export const createServiceService = ({ repository }: ServiceServiceDeps) => {
  const list = (accountId: string, professionalId: string) =>
    repository.list(accountId, professionalId);

  const create = async (
    accountId: string,
    professionalId: string,
    input: z.infer<typeof CreateServiceSchema>,
  ) => {
    const row = await repository.insert(accountId, professionalId, input);
    if (!row) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "No se pudo crear el servicio",
      });
    }
    return row;
  };

  const update = async (
    accountId: string,
    professionalId: string,
    id: string,
    data: z.infer<typeof UpdateServiceSchema>,
  ) => {
    const row = await repository.update(accountId, professionalId, id, data);
    if (!row) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Servicio no encontrado",
      });
    }
    return row;
  };

  const setActive = (
    accountId: string,
    professionalId: string,
    id: string,
    isActive: boolean,
  ) => update(accountId, professionalId, id, { isActive });

  return { list, create, update, setActive };
};
export type ServiceService = ReturnType<typeof createServiceService>;
