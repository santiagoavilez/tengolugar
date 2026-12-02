import { TRPCError } from "@trpc/server";

import type { AccessStatus } from "@acme/db/access-rules";
import { ACCESS_PERIOD_DAYS, getAccessState } from "@acme/db/access-rules";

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
    "listAccounts" | "extendAccess" | "updateAccess"
  >;
  listMonthlyCosts: (
    accountIds: string[],
    from: Date,
    to: Date,
  ) => Promise<
    { accountId: string | null; messages: number; estimatedUsd: number }[]
  >;
  users: ClerkUsersPort;
  now?: () => Date;
  log?: (message: string, error?: unknown) => void;
}

const notFound = () =>
  new TRPCError({ code: "NOT_FOUND", message: "Cuenta no encontrada" });

/** The product owner's view of every paying account, and the hand-set access. */
export const createAdminService = ({
  repository,
  listMonthlyCosts,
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
    // WhatsApp cost is grouped by calendar month in UTC, not by tenant timezone.
    const year = current.getUTCFullYear();
    const month = current.getUTCMonth();
    const [found, costs] = await Promise.all([
      // Clerk only adds contact details: the table still loads without it.
      users(ids).catch((error: unknown) => {
        log("admin: could not read Clerk users", error);
        return new Map<string, ClerkUserInfo>();
      }),
      listMonthlyCosts(
        rows.map((r) => r.id),
        new Date(Date.UTC(year, month, 1)),
        new Date(Date.UTC(year, month + 1, 1)),
      ).catch(() => {
        log("admin: could not read WhatsApp costs");
        return null;
      }),
    ]);
    const byAccount =
      costs &&
      new Map(costs.map(({ accountId, ...cost }) => [accountId, cost]));
    return rows.map((r) => {
      const user = r.ownerClerkUserId ? found.get(r.ownerClerkUserId) : null;
      return {
        ...r,
        ...getAccessState(r, current),
        email: user?.email ?? null,
        lastActiveAt: user?.lastActiveAt ?? null,
        whatsappThisMonth:
          byAccount &&
          (byAccount.get(r.id) ?? {
            messages: 0,
            estimatedUsd: 0,
          }),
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

  /** "+30 días": atomic in the repository, so concurrent clicks never lose days. */
  const extend = async (accountId: string) => {
    const row = await repository.extendAccess(accountId, ACCESS_PERIOD_DAYS);
    if (!row) throw notFound();
    return row;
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
