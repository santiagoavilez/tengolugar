import type { db as DbClient } from "@acme/db";
import { Account, and, ClientNote, eq, Professional } from "@acme/db";

export const createClientsRepository = (db: typeof DbClient) => {
  const owned = (accountId: string, professionalId: string, key: string) =>
    and(
      eq(ClientNote.accountId, accountId),
      eq(ClientNote.professionalId, professionalId),
      eq(ClientNote.clientKey, key),
    );

  const findTimezone = async (accountId: string, professionalId: string) => {
    const [row] = await db
      .select({ timezone: Account.timezone })
      .from(Account)
      .innerJoin(Professional, eq(Professional.accountId, Account.id))
      .where(
        and(eq(Account.id, accountId), eq(Professional.id, professionalId)),
      )
      .limit(1);
    return row?.timezone ?? null;
  };

  const findNote = async (
    accountId: string,
    professionalId: string,
    key: string,
  ) => {
    const [row] = await db
      .select()
      .from(ClientNote)
      .where(owned(accountId, professionalId, key))
      .limit(1);
    return row ?? null;
  };

  const saveNote = async (
    accountId: string,
    professionalId: string,
    clientKey: string,
    note: string,
  ) => {
    if (note === "") {
      await db
        .delete(ClientNote)
        .where(owned(accountId, professionalId, clientKey));
      return;
    }
    const [row] = await db
      .insert(ClientNote)
      .values({ accountId, professionalId, clientKey, note })
      .onConflictDoUpdate({
        target: [ClientNote.professionalId, ClientNote.clientKey],
        set: { note, updatedAt: new Date() },
        setWhere: owned(accountId, professionalId, clientKey),
      })
      .returning({ id: ClientNote.id });
    if (!row) throw new Error("Client note ownership mismatch");
  };

  return { findTimezone, findNote, saveNote };
};
export type ClientsRepository = ReturnType<typeof createClientsRepository>;
