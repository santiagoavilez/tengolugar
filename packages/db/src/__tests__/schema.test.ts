import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import {
  Account,
  Booking,
  bookingStatus,
  ClientNote,
  Professional,
  PushSubscription,
  RateLimit,
  ScheduleException,
  Service,
  WeeklySchedule,
} from "../schema";

const accountOwned = [
  ClientNote,
  Professional,
  Service,
  WeeklySchedule,
  ScheduleException,
  Booking,
  PushSubscription,
];
const professionalChildren = [
  ClientNote,
  Service,
  WeeklySchedule,
  ScheduleException,
  Booking,
  PushSubscription,
];

const cols = (names: { name: string }[]) => names.map((c) => c.name).join(",");

describe("table configs", () => {
  it("stores the optional cancellation reason and notice claim", () => {
    expect(Booking.cancellationReason.getSQLType()).toBe("text");
    expect(Booking.cancellationReason.notNull).toBe(false);
    expect(Booking.cancellationNoticeSentAt.getSQLType()).toBe(
      "timestamp with time zone",
    );
    expect(Booking.cancellationNoticeSentAt.notNull).toBe(false);
  });

  it("stores expiry independently from cancellation and has deposit lifecycle fields", () => {
    expect(bookingStatus.enumValues).toContain("expired");
    for (const column of [
      Booking.depositReminderSentAt,
      Booking.lateResolvedAt,
    ]) {
      expect(column.getSQLType()).toBe("timestamp with time zone");
      expect(column.notNull).toBe(false);
    }
    for (const column of [Booking.payAtVenue, Booking.lateProof]) {
      expect(column.notNull).toBe(true);
      expect(column.default).toBe(false);
    }
  });
  it("every table except Account has an accountId column", () => {
    for (const t of accountOwned) {
      expect(getTableConfig(t).columns.map((c) => c.name)).toContain(
        "accountId",
      );
    }
    expect(getTableConfig(Account).columns.map((c) => c.name)).not.toContain(
      "accountId",
    );
  });

  it("RateLimit, the one table without accountId, holds only the counter", () => {
    expect(getTableConfig(RateLimit).columns.map((c) => c.name)).toEqual([
      "key",
      "windowStart",
      "count",
    ]);
  });

  it("every professional child has the composite tenant FK", () => {
    for (const t of professionalChildren) {
      const fks = getTableConfig(t).foreignKeys.map((fk) => {
        const r = fk.reference();
        return `${cols(r.columns)}->${cols(r.foreignColumns)}`;
      });
      expect(fks).toContain("accountId,professionalId->accountId,id");
    }
  });

  it("Professional has a global slug and unique(account, id) and (account, clerk user)", () => {
    const cfg = getTableConfig(Professional);
    expect(cfg.columns.find((c) => c.name === "slug")?.isUnique).toBe(true);
    const names = cfg.uniqueConstraints.map((u) => cols(u.columns));
    expect(names).toContain("accountId,id");
    expect(names).toContain("accountId,clerkUserId");
  });

  it("PushSubscription has a globally unique endpoint and an index by barber", () => {
    const cfg = getTableConfig(PushSubscription);
    expect(cfg.columns.find((c) => c.name === "endpoint")?.isUnique).toBe(true);
    // The send path reads a barber's active devices on every public booking.
    expect(
      cfg.indexes.map((i) =>
        i.config.columns.map((c) => (c as { name: string }).name).join(","),
      ),
    ).toContain("accountId,professionalId");
  });

  it("Service has duration and price checks", () => {
    expect(getTableConfig(Service).checks.length).toBeGreaterThanOrEqual(2);
  });

  it("WeeklySchedule, ScheduleException and Booking have range checks", () => {
    expect(getTableConfig(WeeklySchedule).checks.length).toBeGreaterThanOrEqual(
      2,
    );
    expect(
      getTableConfig(ScheduleException).checks.length,
    ).toBeGreaterThanOrEqual(1);
    expect(getTableConfig(Booking).checks.length).toBeGreaterThanOrEqual(1);
  });

  it("Account has unique clerk org, the kind checks and the individual-owner index", () => {
    const cfg = getTableConfig(Account);
    expect(cfg.columns.find((c) => c.name === "clerkOrgId")?.isUnique).toBe(
      true,
    );
    expect(cfg.checks.map((c) => c.name)).toEqual(
      expect.arrayContaining([
        "account_shop_has_org",
        "account_individual_has_owner",
      ]),
    );
    expect(cfg.indexes.map((i) => i.config.name)).toContain(
      "account_individual_owner_unique",
    );
  });

  it("Booking has the availability lookup index and no resourceId", () => {
    const cfg = getTableConfig(Booking);
    const idx = cfg.indexes.map((i) =>
      i.config.columns.map((c) => ("name" in c ? c.name : "")).join(","),
    );
    expect(idx).toContain("professionalId,startsAt");
    expect(cfg.columns.map((c) => c.name)).not.toContain("resourceId");
  });
});

describe("booking_no_overlap migration", () => {
  const dir = join(__dirname, "../../migrations");
  const file = readdirSync(dir).find((f) =>
    f.endsWith("booking_no_overlap.sql"),
  );

  it("exists and contains the EXCLUDE constraint with the status filter", () => {
    expect(file).toBeDefined();
    const sql = readFileSync(join(dir, file ?? ""), "utf8");
    expect(sql).toContain("CREATE EXTENSION IF NOT EXISTS btree_gist");
    expect(sql).toContain("EXCLUDE USING gist");
    expect(sql).toContain("professional_id WITH =");
    expect(sql).toMatch(/tstzrange\(starts_at, ends_at, '\[\)'\) WITH &&/);
    expect(sql).toMatch(/status IN \('pending_deposit', 'confirmed'\)/);
  });
});
