import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import {
  Booking,
  Professional,
  ProfessionalService,
  Resource,
  ScheduleException,
  Service,
  Tenant,
  WeeklySchedule,
} from "../schema";

const tenantScoped = [
  Professional,
  Service,
  ProfessionalService,
  WeeklySchedule,
  ScheduleException,
  Resource,
  Booking,
];

describe("table configs", () => {
  it("every table except Tenant has a tenantId column", () => {
    for (const t of tenantScoped) {
      expect(getTableConfig(t).columns.map((c) => c.name)).toContain(
        "tenantId",
      );
    }
    expect(getTableConfig(Tenant).columns.map((c) => c.name)).not.toContain(
      "tenantId",
    );
  });

  it("Professional has unique(tenant, slug) and unique(tenant, clerk user)", () => {
    const names = getTableConfig(Professional).uniqueConstraints.map((u) =>
      u.columns.map((c) => c.name).join(","),
    );
    expect(names).toContain("tenantId,slug");
    expect(names).toContain("tenantId,clerkUserId");
  });

  it("ProfessionalService has unique(professional, service) and checks", () => {
    const cfg = getTableConfig(ProfessionalService);
    expect(
      cfg.uniqueConstraints.map((u) => u.columns.map((c) => c.name).join(",")),
    ).toContain("professionalId,serviceId");
    expect(cfg.checks.length).toBeGreaterThanOrEqual(2);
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

  it("Tenant has unique clerk org and slug", () => {
    const cols = getTableConfig(Tenant).columns;
    expect(cols.find((c) => c.name === "clerkOrgId")?.isUnique).toBe(true);
    expect(cols.find((c) => c.name === "slug")?.isUnique).toBe(true);
  });

  it("Booking has the availability lookup index", () => {
    const idx = getTableConfig(Booking).indexes.map((i) =>
      i.config.columns.map((c) => ("name" in c ? c.name : "")).join(","),
    );
    expect(idx).toContain("tenantId,professionalId,startsAt");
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
