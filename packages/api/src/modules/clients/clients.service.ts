import { TRPCError } from "@trpc/server";

import type { ClientsRepository } from "./clients.repository";

/** Booking owns client identity and appointment history; consumers receive no booking secrets. */
export interface ClientRecordsPort {
  findClient(
    accountId: string,
    professionalId: string,
    key: string,
    clerkUserId?: string,
  ): Promise<{
    clientKey: string;
    name: string;
    phone: string | null;
    visits: {
      id: string;
      startsAt: Date;
      serviceName: string | null;
      status: string;
      price: number | null;
    }[];
  } | null>;
}

export const createClientsService = ({
  repository,
  bookings,
}: {
  repository: ClientsRepository;
  bookings: ClientRecordsPort;
}) => {
  const record = async (
    accountId: string,
    professionalId: string,
    key: string,
    clerkUserId?: string,
  ) => {
    const timezone = await repository.findTimezone(accountId, professionalId);
    if (!timezone)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Cuenta no encontrada",
      });
    const client = await bookings.findClient(
      accountId,
      professionalId,
      key,
      clerkUserId,
    );
    if (!client) return { timezone, client: null, note: "", visits: [] };
    const note = await repository.findNote(
      accountId,
      professionalId,
      client.clientKey,
    );
    return {
      timezone,
      client: { name: client.name, phone: client.phone },
      note: note?.note ?? "",
      visits: client.visits,
    };
  };

  const saveNote = async (
    accountId: string,
    professionalId: string,
    input: { clientKey: string; note: string },
    clerkUserId?: string,
  ) => {
    const client = await bookings.findClient(
      accountId,
      professionalId,
      input.clientKey,
      clerkUserId,
    );
    if (!client)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "No encontramos a este cliente",
      });
    await repository.saveNote(
      accountId,
      professionalId,
      client.clientKey,
      input.note,
    );
    return { note: input.note };
  };

  return { record, saveNote };
};
