import type { TRPCRouterRecord } from "@trpc/server";

import { ClientRecordSchema, SaveClientNoteSchema } from "@acme/db";
import { db } from "@acme/db/client";

import { professionalProcedure } from "../../trpc";
import { clientRecords } from "../booking/booking.router";
import { createClientsRepository } from "./clients.repository";
import { createClientsService } from "./clients.service";

const clients = createClientsService({
  repository: createClientsRepository(db),
  bookings: clientRecords,
});

export const createClientsRouter = () =>
  ({
    record: professionalProcedure
      .input(ClientRecordSchema)
      .query(({ ctx, input }) =>
        clients.record(
          ctx.accountId,
          ctx.professionalId,
          input.clientKey,
          ctx.auth.userId,
        ),
      ),
    saveNote: professionalProcedure
      .input(SaveClientNoteSchema)
      .mutation(({ ctx, input }) =>
        clients.saveNote(
          ctx.accountId,
          ctx.professionalId,
          input,
          ctx.auth.userId,
        ),
      ),
  }) satisfies TRPCRouterRecord;
