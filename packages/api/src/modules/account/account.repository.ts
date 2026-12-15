import type { db as DbClient } from "@acme/db";
import {
  Account,
  and,
  eq,
  PhotoDeletion,
  Professional,
  TrialPhone,
} from "@acme/db";
import { TRIAL_DAYS } from "@acme/db/access-rules";

type DbType = typeof DbClient;
interface OnboardInput {
  name: string;
  slug: string;
  whatsapp: string;
  locationAddress: string;
  city: string;
  province: string;
  locationName?: string;
  bio?: string;
  photoPublicId: string;
}
interface EditProfileInput {
  name: string;
  whatsapp: string;
  bio: string | null;
  locationName: string | null;
  locationAddress: string;
  city: string;
  province: string;
}
interface DepositSettingsInput {
  depositMode: "off" | "transfer";
  depositAmount: number | null;
  transferAlias: string | null;
  holdMinutes: number;
}

export const createAccountRepository = (db: DbType, now = () => new Date()) => {
  const isTrialPhoneClaimed = async (phone: string) => {
    const [row] = await db
      .select({ phone: TrialPhone.phone })
      .from(TrialPhone)
      .where(eq(TrialPhone.phone, phone))
      .limit(1);
    return !!row;
  };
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

  /**
   * Account and professional in ONE transaction: no orphan account on failure.
   * `claimPhone` (only for a number proven with a code) takes the number's one
   * free trial; an unproven number never claims, so nobody can burn another
   * person's number.
   */
  const onboard = (
    clerkUserId: string,
    input: OnboardInput,
    claimPhone: boolean,
  ) =>
    db.transaction(async (tx) => {
      const at = now();
      const claimed = !claimPhone
        ? true
        : (
            await tx
              .insert(TrialPhone)
              .values({ phone: input.whatsapp })
              .onConflictDoNothing()
              .returning({ phone: TrialPhone.phone })
          ).length > 0;
      const [account] = await tx
        .insert(Account)
        .values({
          kind: "individual",
          ownerClerkUserId: clerkUserId,
          name: input.name,
          locationName: input.locationName,
          locationAddress: input.locationAddress,
          city: input.city,
          province: input.province,
          // A number that already had its trial starts on Free (a trial that ends now).
          accessStatus: "trial",
          accessUntil: claimed
            ? new Date(at.getTime() + TRIAL_DAYS * 86_400_000)
            : at,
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

  /** Name lives on both rows; one transaction keeps them in sync. Null when the ids do not match. */
  const editProfile = (
    accountId: string,
    professionalId: string,
    input: EditProfileInput,
    claimPhone = false,
  ) =>
    db.transaction(async (tx) => {
      const updatedAt = new Date();
      const [professional] = await tx
        .update(Professional)
        .set({
          name: input.name,
          whatsapp: input.whatsapp,
          bio: input.bio,
          updatedAt,
        })
        .where(
          and(
            eq(Professional.accountId, accountId),
            eq(Professional.id, professionalId),
          ),
        )
        .returning();
      if (!professional) return null;
      const [account] = await tx
        .update(Account)
        .set({
          name: input.name,
          locationName: input.locationName,
          locationAddress: input.locationAddress,
          city: input.city,
          province: input.province,
          updatedAt,
        })
        .where(eq(Account.id, accountId))
        .returning();
      if (!account) throw new Error("Account update returned no row");
      if (claimPhone)
        await tx
          .insert(TrialPhone)
          .values({ phone: input.whatsapp })
          .onConflictDoNothing();
      return { account, professional };
    });

  /** Deposit terms live on the professional, the hold on the account: one transaction saves both. */
  const updateDeposit = (
    accountId: string,
    professionalId: string,
    input: DepositSettingsInput & {
      savedMode: DepositSettingsInput["depositMode"];
    },
  ) =>
    db.transaction(async (tx) => {
      const owner = and(
        eq(Professional.accountId, accountId),
        eq(Professional.id, professionalId),
      );
      const [current] = await tx
        .select({ depositMode: Professional.depositMode })
        .from(Professional)
        .where(owner)
        .for("update");
      if (!current) return null;
      if (current.depositMode !== input.savedMode)
        return "mode_changed" as const;
      const updatedAt = new Date();
      const [professional] = await tx
        .update(Professional)
        .set({
          depositMode: input.depositMode,
          depositAmount: input.depositAmount,
          transferAlias: input.transferAlias,
          updatedAt,
        })
        .where(
          and(
            eq(Professional.accountId, accountId),
            eq(Professional.id, professionalId),
          ),
        )
        .returning();
      if (!professional) return null;
      const [account] = await tx
        .update(Account)
        .set({ holdMinutes: input.holdMinutes, updatedAt })
        .where(eq(Account.id, accountId))
        .returning();
      if (!account) throw new Error("Account update returned no row");
      return { account, professional };
    });

  /** Swaps the photo and returns the one it replaced; the row lock orders concurrent swaps. */
  /**
   * Swaps the photo and, in the same transaction, queues the replaced file
   * for deletion when it lives under `ownPrefix` (the caller's folder) and is
   * not the new one. `queued` says whether it was.
   */
  const replacePhoto = (
    accountId: string,
    professionalId: string,
    photoPublicId: string,
    ownPrefix: string,
  ) =>
    db.transaction(async (tx) => {
      const scope = and(
        eq(Professional.accountId, accountId),
        eq(Professional.id, professionalId),
      );
      const [current] = await tx
        .select({ photoPublicId: Professional.photoPublicId })
        .from(Professional)
        .where(scope)
        .for("update");
      if (!current) return null;
      const [professional] = await tx
        .update(Professional)
        .set({ photoPublicId, updatedAt: new Date() })
        .where(scope)
        .returning();
      if (!professional) throw new Error("Photo update returned no row");
      const previous = current.photoPublicId;
      const queued =
        !!previous &&
        previous !== photoPublicId &&
        previous.startsWith(ownPrefix);
      if (queued)
        await tx
          .insert(PhotoDeletion)
          .values({ publicId: previous, accountId })
          .onConflictDoNothing();
      return { previous, queued, professional };
    });

  return {
    findContextByClerkUserId,
    onboard,
    isSlugTaken,
    updateProfessional,
    updateAccount,
    editProfile,
    replacePhoto,
    isTrialPhoneClaimed,
    updateDeposit,
  };
};
export type AccountRepository = ReturnType<typeof createAccountRepository>;
