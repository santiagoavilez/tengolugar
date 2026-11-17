import { TRPCError } from "@trpc/server";

import type { AccessStatus } from "@acme/db/access-rules";
import { extendAccessUntil, getAccessState } from "@acme/db/access-rules";

import type { AdminRepository } from "./admin.repository";

const DAY_MS = 86_400_000;
/** "Turnos de los últimos 7 días": bookings created in this window. */
const ACTIVITY_DAYS = 7;

export interface ClerkUserInfo {
  email: string | null;
  lastActiveAt: Date | null;
}

/** Email and last activity of Clerk users, by id (missing ids are left out). */
export type ClerkUsersPort = (
  clerkUserIds: string[],
) => Promise<Map<string, ClerkUserInfo>>;

export interface AdminServiceDeps {
  repository: Pick<
    AdminRepository,
    "listAccounts" | "findAccess" | "updateAccess"
  >;
  users: ClerkUsersPort;
  now?: () => Date;
  log?: (message: string, error: unknown) => void;
}

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "Cuenta no encontrada" });

/** The product owner's view of every paying account, and the hand-set access. */
export const createAdminService = ({
  repository,
  users,
  now = () => new Date(),
  log = console.error,
}: AdminServiceDeps) => {
  const list = async () => {
    const current = now();
    const rows = await repository.listAccounts(
      new Date(current.getTime() - ACTIVITY_DAYS * DAY_MS),
    );
    const ids = rows.flatMap((r) =>
      r.ownerClerkUserId ? [r.ownerClerkUserId] : [],
    );
    // Clerk only adds contact details: the table still loads without it.
    const found = await users(ids).catch((error: unknown) => {
      log("admin: could not read Clerk users", error);
      return new Map<string, ClerkUserInfo>();
    });
    return rows.map((r) => {
      const user = r.ownerClerkUserId ? found.get(r.ownerClerkUserId) : null;
      return {
        ...r,
        ...getAccessState(r, current),
        email: user?.email ?? null,
        lastActiveAt: user?.lastActiveAt ?? null,
      };
    });
  };

  const update = async (
    accountId: string,
    data: { accessStatus?: AccessStatus; accessUntil?: Date },
  ) => {
    const row = await repository.updateAccess(accountId, data);
    if (!row) throw notFound();
    return row;
  };

  /** "+30 días": from the later of now and the current end, and paying. */
  const extend = async (accountId: string) => {
    const access = await repository.findAccess(accountId);
    if (!access) throw notFound();
    return update(accountId, {
      accessStatus: "active",
      accessUntil: extendAccessUntil(access.accessUntil, now()),
    });
  };

  return {
    list,
    extend,
    suspend: (accountId: string) =>
      update(accountId, { accessStatus: "suspended" }),
    // Back to paying with the same end date; "+30 días" moves the date.
    reactivate: (accountId: string) =>
      update(accountId, { accessStatus: "active" }),
    setUntil: (accountId: string, accessUntil: Date) =>
      update(accountId, { accessUntil }),
  };
};
