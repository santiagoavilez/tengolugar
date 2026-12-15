import type { TRPCRouterRecord } from "@trpc/server";
import { createClerkClient } from "@clerk/backend";

import {
  AdminAccountSchema,
  AdminSetAccessUntilSchema,
  AdminSetPlanSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import type { ClerkUsersPort } from "./admin.service";
import { adminProcedure } from "../../trpc";
import { createAgendaCopilotUsageRepository } from "../booking/agenda-copilot-usage.repository";
import { createWhatsAppMessageRepository } from "../whatsapp-message/whatsapp-message.repository";
import { createAdminRepository } from "./admin.repository";
import { createAdminService } from "./admin.service";

// Env is read here, not in the Next app: this package has no access to `~/env`.
const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });

const clerkUsers: ClerkUsersPort = async (ids) => {
  if (ids.length === 0) return new Map();
  // shortcut: one page of 500 users; page through them past that many accounts.
  const { data } = await clerk.users.getUserList({ userId: ids, limit: 500 });
  return new Map(
    data.map((u) => [
      u.id,
      {
        email: u.primaryEmailAddress?.emailAddress ?? null,
        lastActiveAt: u.lastActiveAt ? new Date(u.lastActiveAt) : null,
      },
    ]),
  );
};

const admin = createAdminService({
  repository: createAdminRepository(db),
  listMonthlyCosts: createWhatsAppMessageRepository(db).listMonthlyCosts,
  listMonthlyCopilotUsage:
    createAgendaCopilotUsageRepository(db).listMonthlyUsage,
  users: clerkUsers,
});

export const createAdminRouter = () =>
  ({
    accounts: adminProcedure.query(() => admin.list()),
    extend: adminProcedure
      .input(AdminAccountSchema)
      .mutation(({ input }) => admin.extend(input.accountId)),
    suspend: adminProcedure
      .input(AdminAccountSchema)
      .mutation(({ input }) => admin.suspend(input.accountId)),
    reactivate: adminProcedure
      .input(AdminAccountSchema)
      .mutation(({ input }) => admin.reactivate(input.accountId)),
    setUntil: adminProcedure
      .input(AdminSetAccessUntilSchema)
      .mutation(({ input }) =>
        admin.setUntil(input.accountId, input.accessUntil),
      ),
    setPlan: adminProcedure
      .input(AdminSetPlanSchema)
      .mutation(({ input }) => admin.setPlan(input.accountId, input.plan)),
  }) satisfies TRPCRouterRecord;
