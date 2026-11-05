import type { db as DbClient } from "@acme/db";
import { Account, and, eq, Professional } from "@acme/db";

type DbType = typeof DbClient;
interface OnboardInput {
  name: string;
  slug: string;
  whatsapp: string;
  locationAddress: string;
  locationName?: string;
  bio?: string;
  photoPublicId: string;
}

export const createAccountRepository = (db: DbType) => {
  /** The individual account owned by a Clerk user and its professional. */
  const findContextByClerkUserId = async (clerkUserId: string) => {
    const [row] = await db
      .select({ account: Account, professional: Professional })
      .from(Account)
      .innerJoin(Professional, eq(Professional.accountId, Account.id))
      .where(
        and(
          eq(Account.kind, "individual"),
          eq(Account.ownerClerkUserId, clerkUserId),
          eq(Professional.clerkUserId, clerkUserId),
        ),
      )
      .limit(1);
    return row ?? null;
  };

  /** Account and professional in ONE transaction: no orphan account on failure. */
  const onboard = (clerkUserId: string, input: OnboardInput) =>
    db.transaction(async (tx) => {
      const [account] = await tx
        .insert(Account)
        .values({
          kind: "individual",
          ownerClerkUserId: clerkUserId,
          name: input.name,
          locationName: input.locationName,
          locationAddress: input.locationAddress,
        })
        .returning();
      if (!account) throw new Error("Account insert returned no row");
      const [professional] = await tx
        .insert(Professional)
        .values({
          accountId: account.id,
          clerkUserId,
          slug: input.slug,
          name: input.name,
          whatsapp: input.whatsapp,
          photoPublicId: input.photoPublicId,
          bio: input.bio,
        })
        .returning();
      if (!professional) throw new Error("Professional insert returned no row");
      return { account, professional };
    });

  /** Slugs are unique across ALL accounts (public links share one namespace). */
  const isSlugTaken = async (slug: string) => {
    const [row] = await db
      .select({ id: Professional.id })
      .from(Professional)
      .where(eq(Professional.slug, slug))
      .limit(1);
    return !!row;
  };

  const updateProfessional = async (
    accountId: string,
    professionalId: string,
    data: Partial<typeof Professional.$inferInsert>,
  ) => {
    const [row] = await db
      .update(Professional)
      .set({ ...data, updatedAt: new Date() })
      .where(
        and(
          eq(Professional.accountId, accountId),
          eq(Professional.id, professionalId),
        ),
      )
      .returning();
    return row ?? null;
  };

  const updateAccount = async (
    accountId: string,
    data: Partial<typeof Account.$inferInsert>,
  ) => {
    const [row] = await db
      .update(Account)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(Account.id, accountId))
      .returning();
    return row ?? null;
  };

  return {
    findContextByClerkUserId,
    onboard,
    isSlugTaken,
    updateProfessional,
    updateAccount,
  };
};
export type AccountRepository = ReturnType<typeof createAccountRepository>;
