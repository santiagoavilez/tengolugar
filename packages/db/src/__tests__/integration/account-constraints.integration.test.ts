import { readFileSync } from "node:fs";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  Account,
  Booking,
  Professional,
  PushSubscription,
  ScheduleException,
  Service,
  WeeklySchedule,
} from "../../schema";
import {
  closeTestDb,
  pgErrorCode,
  seedAccount,
  seedProfessional,
  setupTestDb,
  testDb,
  truncateAll,
} from "../../testing/harness";

const CHECK = "23514";
const UNIQUE = "23505";
const FK = "23503";
const code = (c: string) => (e: unknown) => pgErrorCode(e) === c;

describe("account model constraints (real migrations on Postgres)", () => {
  beforeAll(setupTestDb);
  afterAll(closeTestDb);
  beforeEach(truncateAll);

  describe("Transfer deposit terms", () => {
    it.each([
      { depositAmount: null, transferAlias: "ana.unas" },
      { depositAmount: 5000, transferAlias: null },
      { depositAmount: 0, transferAlias: "ana.unas" },
      { depositAmount: 5000, transferAlias: "   " },
    ])("rejects transfer deposits with %o", async (terms) => {
      const account = await seedAccount("terms");
      const professional = await seedProfessional(account.id, "terms");
      await expect(
        testDb()
          .update(Professional)
          .set({ depositMode: "transfer", ...terms })
          .where(eq(Professional.id, professional.id)),
      ).rejects.toSatisfy(code(CHECK));
    });

    it("accepts transfer deposits with an amount and an alias, and off without them", async () => {
      const account = await seedAccount("terms-ok");
      const professional = await seedProfessional(account.id, "terms-ok");
      const set = (values: Partial<typeof Professional.$inferInsert>) =>
        testDb()
          .update(Professional)
          .set(values)
          .where(eq(Professional.id, professional.id));
      await set({
        depositMode: "transfer",
        depositAmount: 5000,
        transferAlias: "ana.unas",
      });
      await set({
        depositMode: "off",
        depositAmount: null,
        transferAlias: null,
      });
    });

    it("migration 0031 turns off transfer deposits stored without terms instead of failing", async () => {
      const account = await seedAccount("terms-0031");
      const professional = await seedProfessional(account.id, "terms-0031");
      // Back to the check before 0031, which let NULL terms through (NULL > 0 is unknown).
      await testDb().execute(
        sql.raw(`ALTER TABLE "professional" DROP CONSTRAINT "professional_deposit_transfer_terms";
          ALTER TABLE "professional" ADD CONSTRAINT "professional_deposit_transfer_terms" CHECK ("professional"."deposit_mode" <> 'transfer' OR ("professional"."deposit_amount" > 0 AND length(btrim("professional"."transfer_alias")) > 0));`),
      );
      await testDb()
        .update(Professional)
        .set({
          depositMode: "transfer",
          depositAmount: 5000,
          transferAlias: null,
        })
        .where(eq(Professional.id, professional.id));

      const migration = readFileSync(
        new URL(
          "../../../migrations/0031_deposit_terms_not_null.sql",
          import.meta.url,
        ),
        "utf8",
      );
      for (const statement of migration.split("--> statement-breakpoint"))
        await testDb().execute(sql.raw(statement));

      const [row] = await testDb()
        .select({
          depositMode: Professional.depositMode,
          depositAmount: Professional.depositAmount,
        })
        .from(Professional)
        .where(eq(Professional.id, professional.id));
      expect(row).toEqual({ depositMode: "off", depositAmount: 5000 });
      await expect(
        testDb()
          .update(Professional)
          .set({ depositMode: "transfer" })
          .where(eq(Professional.id, professional.id)),
      ).rejects.toSatisfy(code(CHECK));
    });
  });

  describe("Account kind checks", () => {
    it("rejects a shop without a Clerk organization", async () => {
      await expect(
        testDb().insert(Account).values({ kind: "shop", name: "Shop" }),
      ).rejects.toSatisfy(code(CHECK));
    });

    it("rejects an individual without an owner Clerk user", async () => {
      await expect(
        testDb().insert(Account).values({ kind: "individual", name: "Juan" }),
      ).rejects.toSatisfy(code(CHECK));
    });

    it("accepts a shop with an organization and an individual with an owner", async () => {
      await expect(
        testDb()
          .insert(Account)
          .values({ kind: "shop", name: "Shop", clerkOrgId: "org_1" }),
      ).resolves.toBeDefined();
      await expect(seedAccount("juan")).resolves.toBeDefined();
    });

    it("rejects a second shop with the same Clerk organization", async () => {
      const shop = { kind: "shop", name: "Shop", clerkOrgId: "org_1" } as const;
      await testDb().insert(Account).values(shop);
      await expect(testDb().insert(Account).values(shop)).rejects.toSatisfy(
        code(UNIQUE),
      );
    });
  });

  describe("one individual account per Clerk user", () => {
    it("rejects a second individual account for the same owner", async () => {
      await seedAccount("juan");
      await expect(seedAccount("juan")).rejects.toSatisfy(code(UNIQUE));
    });

    it("still lets that Clerk user own a shop account", async () => {
      await seedAccount("juan");
      await expect(
        testDb().insert(Account).values({
          kind: "shop",
          name: "Shop",
          clerkOrgId: "org_juan",
          ownerClerkUserId: "user_juan",
        }),
      ).resolves.toBeDefined();
    });
  });

  describe("Professional", () => {
    it("keeps the slug globally unique across accounts", async () => {
      const a = await seedAccount("a");
      const b = await seedAccount("b");
      await seedProfessional(a.id, "juan");
      await expect(seedProfessional(b.id, "juan")).rejects.toSatisfy(
        code(UNIQUE),
      );
    });

    it("rejects a malformed slug", async () => {
      const a = await seedAccount("a");
      await expect(seedProfessional(a.id, "Juan Perez")).rejects.toSatisfy(
        code(CHECK),
      );
    });

    it("allows one barber record per (account, Clerk user)", async () => {
      const a = await seedAccount("a");
      const row = { accountId: a.id, clerkUserId: "user_1", name: "J" };
      await testDb()
        .insert(Professional)
        .values({ ...row, slug: "j1" });
      await expect(
        testDb()
          .insert(Professional)
          .values({ ...row, slug: "j2" }),
      ).rejects.toSatisfy(code(UNIQUE));
    });
  });

  describe("tenant consistency (composite FK)", () => {
    // A barber of account B referenced from a row claiming account A.
    const setup = async () => {
      const a = await seedAccount("a");
      const b = await seedAccount("b");
      const barberOfB = await seedProfessional(b.id, "barber-b");
      return { a, b, barberOfB };
    };
    const when = {
      startsAt: new Date("2030-01-07T10:00:00Z"),
      endsAt: new Date("2030-01-07T11:00:00Z"),
    };

    it("rejects a service whose account is not its barber's account", async () => {
      const { a, barberOfB } = await setup();
      await expect(
        testDb().insert(Service).values({
          accountId: a.id,
          professionalId: barberOfB.id,
          name: "Corte",
          durationMin: 30,
          price: 1000,
        }),
      ).rejects.toSatisfy(code(FK));
    });

    it("rejects a weekly schedule row with a mismatched account", async () => {
      const { a, barberOfB } = await setup();
      await expect(
        testDb().insert(WeeklySchedule).values({
          accountId: a.id,
          professionalId: barberOfB.id,
          dayOfWeek: 1,
          startMinute: 540,
          endMinute: 1080,
        }),
      ).rejects.toSatisfy(code(FK));
    });

    it("rejects a schedule exception with a mismatched account", async () => {
      const { a, barberOfB } = await setup();
      await expect(
        testDb()
          .insert(ScheduleException)
          .values({
            accountId: a.id,
            professionalId: barberOfB.id,
            kind: "break",
            ...when,
          }),
      ).rejects.toSatisfy(code(FK));
    });

    it("rejects a push subscription with a mismatched account", async () => {
      const { a, barberOfB } = await setup();
      await expect(
        testDb().insert(PushSubscription).values({
          accountId: a.id,
          professionalId: barberOfB.id,
          endpoint: "https://push.example/1",
          p256dh: "key",
          auth: "secret",
        }),
      ).rejects.toSatisfy(code(FK));
    });

    it("keeps a push endpoint unique across barbers", async () => {
      const { b, barberOfB } = await setup();
      const other = await seedProfessional(b.id, "barber-b2");
      const row = {
        endpoint: "https://push.example/1",
        p256dh: "k",
        auth: "s",
      };
      await testDb()
        .insert(PushSubscription)
        .values({ accountId: b.id, professionalId: barberOfB.id, ...row });
      await expect(
        testDb()
          .insert(PushSubscription)
          .values({ accountId: b.id, professionalId: other.id, ...row }),
      ).rejects.toSatisfy(code(UNIQUE));
    });

    it("rejects a booking with a mismatched account", async () => {
      const { a, barberOfB } = await setup();
      await expect(
        testDb()
          .insert(Booking)
          .values({
            accountId: a.id,
            professionalId: barberOfB.id,
            kind: "appointment",
            status: "confirmed",
            ...when,
          }),
      ).rejects.toSatisfy(code(FK));
    });

    it("rejects a booking whose service belongs to another barber of the same account", async () => {
      const a = await seedAccount("a");
      const barber1 = await seedProfessional(a.id, "barber-1");
      const barber2 = await seedProfessional(a.id, "barber-2");
      const [service] = await testDb()
        .insert(Service)
        .values({
          accountId: a.id,
          professionalId: barber2.id,
          name: "Corte",
          durationMin: 30,
          price: 1000,
        })
        .returning();
      await expect(
        testDb()
          .insert(Booking)
          .values({
            accountId: a.id,
            professionalId: barber1.id,
            serviceId: service?.id,
            kind: "appointment",
            status: "confirmed",
            ...when,
          }),
      ).rejects.toSatisfy(code(FK));
    });

    it("accepts a booking with a NULL service (MATCH SIMPLE skips the check)", async () => {
      const a = await seedAccount("a");
      const barber = await seedProfessional(a.id, "barber-1");
      await expect(
        testDb()
          .insert(Booking)
          .values({
            accountId: a.id,
            professionalId: barber.id,
            serviceId: null,
            kind: "block",
            status: "confirmed",
            ...when,
          }),
      ).resolves.toBeDefined();
    });

    it("accepts a booking with the barber's own service", async () => {
      const a = await seedAccount("a");
      const barber = await seedProfessional(a.id, "barber-1");
      const [service] = await testDb()
        .insert(Service)
        .values({
          accountId: a.id,
          professionalId: barber.id,
          name: "Corte",
          durationMin: 30,
          price: 1000,
        })
        .returning();
      await expect(
        testDb()
          .insert(Booking)
          .values({
            accountId: a.id,
            professionalId: barber.id,
            serviceId: service?.id,
            kind: "appointment",
            status: "confirmed",
            ...when,
          }),
      ).resolves.toBeDefined();
    });

    it("accepts the same rows with the matching account", async () => {
      const { b, barberOfB } = await setup();
      await expect(
        testDb()
          .insert(Booking)
          .values({
            accountId: b.id,
            professionalId: barberOfB.id,
            kind: "appointment",
            status: "confirmed",
            locationName: "Barbería Centro",
            ...when,
          }),
      ).resolves.toBeDefined();
    });
  });
});
