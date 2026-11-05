import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { RESERVED_SLUGS } from "@acme/db/onboarding-rules";

import { isPublicBookingPath } from "../lib/public-routes";

describe("isPublicBookingPath", () => {
  it("opens a barber page and the client's booking link", () => {
    for (const p of [
      "/manuel",
      "/manuel/",
      "/e2e-manuel",
      "/reserva/abc_DEF-123",
    ])
      expect(isPublicBookingPath(p), p).toBe(true);
  });

  it("keeps every app route and reserved word private", () => {
    for (const slug of RESERVED_SLUGS)
      expect(isPublicBookingPath(`/${slug}`), slug).toBe(false);
    for (const p of [
      "/",
      "/agenda",
      "/agenda/servicios",
      "/agenda/perfil",
      "/reserva",
      "/manuel/extra",
      "/reserva/abc/extra",
      "/Agenda",
      "/%61genda",
      "/ma nuel",
      "//agenda",
    ])
      expect(isPublicBookingPath(p), p).toBe(false);
  });

  it("covers every top-level route of the app: each one is reserved (or the public reserva)", () => {
    const appDir = path.join(__dirname, "..", "app");
    const routes = readdirSync(appDir, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !/^[_[(@]/.test(e.name))
      .map((e) => e.name);
    expect(routes).toContain("agenda");
    for (const route of routes) {
      expect(RESERVED_SLUGS, `/${route} must be a reserved slug`).toContain(
        route,
      );
      expect(isPublicBookingPath(`/${route}`), route).toBe(false);
    }
  });
});
