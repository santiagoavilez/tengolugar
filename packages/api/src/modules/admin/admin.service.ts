import { TRPCError } from "@trpc/server";

import type { AccessStatus, PaidPlan } from "@acme/db/access-rules";
import {
  ACCESS_PERIOD_DAYS,
  getAccessState,
  planOf,
} from "@acme/db/access-rules";

import type { AdminRepository } from "./admin.repository";
import { BILLING_TIMEZONE, monthWindow } from "../../lib/calendar-day";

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
  listMonthlyCopilotUsage: (
    accountIds: string[],
    from: Date,
    to: Date,
  ) => Promise<
    {
      accountId: string;
      calls: number;
      unresolved: number;
      tokens: number;
      /** USD at the prices configured when each call was recorded. */
      costUsd: number;
      /** Proposals and day logs, and how many the professional discarded or corrected. */
      cards: number;
      discarded: number;
    }[]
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
  listMonthlyCopilotUsage,
  users,
  now = () => new Date(),
  log = console.error,
}: AdminServiceDeps) => {
  const list = async () => {
    const current = now();
    const rows = await repository.listAccounts(
      new Date(current.getTime() - ACTIVITY_DAYS * DAY_MS),
    );
    const clerkIds = rows.flatMap((r) =>
      r.ownerClerkUserId ? [r.ownerClerkUserId] : [],
    );
    // WhatsApp uses the UTC month; the copilot the Buenos Aires one its
    // limits use, so the figure resets with the cap.
    const accountIds = rows.map((r) => r.id);
    const copilotMonth = monthWindow(current, BILLING_TIMEZONE);
    const year = current.getUTCFullYear();
    const month = current.getUTCMonth();
    const from = new Date(Date.UTC(year, month, 1));
    const to = new Date(Date.UTC(year, month + 1, 1));
    const [found, costs, copilotUsage] = await Promise.all([
      // Clerk only adds contact details: the table still loads without it.
      users(clerkIds).catch((error: unknown) => {
        log("admin: could not read Clerk users", error);
        return new Map<string, ClerkUserInfo>();
      }),
      listMonthlyCosts(accountIds, from, to).catch(() => {
        log("admin: could not read WhatsApp costs");
        return null;
      }),
      listMonthlyCopilotUsage(accountIds, ...copilotMonth).catch(
        (error: unknown) => {
          log("admin: could not read copilot usage", error);
          return null;
        },
      ),
    ]);
    const byAccount =
      costs &&
      new Map(costs.map(({ accountId, ...cost }) => [accountId, cost]));
    const copilotByAccount =
      copilotUsage &&
      new Map(
        copilotUsage.map(({ accountId, ...usage }) => [accountId, usage]),
      );
    return rows.map((r) => {
      const user = r.ownerClerkUserId ? found.get(r.ownerClerkUserId) : null;
      return {
        ...r,
        ...getAccessState(r, current),
        effectivePlan: planOf(r, current),
        email: user?.email ?? null,
        lastActiveAt: user?.lastActiveAt ?? null,
        whatsappThisMonth:
          byAccount &&
          (byAccount.get(r.id) ?? {
            messages: 0,
            estimatedUsd: 0,
          }),
        copilotThisMonth:
          copilotByAccount &&
          (copilotByAccount.get(r.id) ?? {
            calls: 0,
            unresolved: 0,
            tokens: 0,
            costUsd: 0,
            cards: 0,
            discarded: 0,
          }),
      };
    });
  };

  const update = async (
    accountId: string,
    data: { accessStatus?: AccessStatus; accessUntil?: Date; plan?: PaidPlan },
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
    // Applies while access is active; a running trial stays Pro (`planOf`).
    setPlan: (accountId: string, plan: PaidPlan) => update(accountId, { plan }),
  };
};
