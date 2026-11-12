import { describe, expect, it } from "vitest";

import { mapsStaticUrl } from "../public-booking-links";
import { startingPrice, statusLabel, weekHours } from "../public-page";

const TZ = "America/Argentina/Buenos_Aires";
// Thursday 2026-11-05, 11:00 in Buenos Aires (UTC-3). `now` is injected: no real clock.
const NOW = new Date("2026-11-05T14:00:00Z");
const local = (date: string, time: string) =>
  new Date(`${date}T${time}:00-03:00`);

describe("statusLabel", () => {
  it("says when an open barber closes", () => {
    expect(
      statusLabel(
        { open: true, closesAt: local("2026-11-05", "20:00") },
        NOW,
        TZ,
      ),
    ).toBe("Abierto ahora · Cierra a las 20:00");
  });

  it("says when a closed barber opens: today, tomorrow or a weekday", () => {
    const opens = (date: string, time: string) =>
      statusLabel({ open: false, opensAt: local(date, time) }, NOW, TZ);
    expect(opens("2026-11-05", "17:30")).toBe("Cerrado · Abre hoy 17:30");
    expect(opens("2026-11-06", "09:00")).toBe("Cerrado · Abre mañana 9:00");
    expect(opens("2026-11-09", "09:00")).toBe("Cerrado · Abre el lunes 9:00");
  });

  it("is just closed without an opening in the next week", () => {
    expect(statusLabel({ open: false, opensAt: null }, NOW, TZ)).toBe(
      "Cerrado",
    );
  });
});

describe("startingPrice", () => {
  it("is the cheapest service, or null without services", () => {
    expect(startingPrice([{ price: 11000 }, { price: 5000 }])).toBe(5000);
    expect(startingPrice([])).toBeNull();
  });
});

describe("weekHours", () => {
  it("lists Monday to Sunday with split shifts and closed days", () => {
    const rows = weekHours([
      { dayOfWeek: 1, startMinute: 840, endMinute: 1200 },
      { dayOfWeek: 1, startMinute: 540, endMinute: 780 },
      { dayOfWeek: 6, startMinute: 540, endMinute: 840 },
    ]);
    expect(rows).toHaveLength(7);
    expect(rows[0]).toEqual({ day: "Lunes", hours: "9:00–13:00, 14:00–20:00" });
    expect(rows[1]).toEqual({ day: "Martes", hours: "Cerrado" });
    expect(rows[5]).toEqual({ day: "Sábado", hours: "9:00–14:00" });
    expect(rows[6]).toEqual({ day: "Domingo", hours: "Cerrado" });
  });
});

describe("mapsStaticUrl", () => {
  it("builds a static map with only the shop marker and no points of interest", () => {
    const url = new URL(
      mapsStaticUrl(
        "Barbería Centro",
        "Roca 123, Córdoba, Argentina",
        "test-key",
      ) ?? "",
    );
    expect(url.origin + url.pathname).toBe(
      "https://maps.googleapis.com/maps/api/staticmap",
    );
    expect(url.searchParams.get("center")).toBe("Roca 123, Córdoba, Argentina");
    expect(url.searchParams.getAll("markers")).toEqual([
      "Roca 123, Córdoba, Argentina",
    ]);
    expect(url.searchParams.getAll("style")).toEqual([
      "feature:poi|visibility:off",
      "feature:transit|visibility:off",
    ]);
    expect(url.searchParams.get("key")).toBe("test-key");
  });
  it("omits the map without a configured key or a location", () => {
    expect(mapsStaticUrl("Shop", "Roca 123")).toBeNull();
    expect(mapsStaticUrl("Shop", "Roca 123", "  ")).toBeNull();
    expect(mapsStaticUrl(null, null, "test-key")).toBeNull();
    expect(mapsStaticUrl("  ", "  ", "test-key")).toBeNull();
  });

  it("uses the place name without an address and encodes query characters", () => {
    const url = new URL(mapsStaticUrl("Shop & Co #1", null, "test-key") ?? "");
    expect(url.searchParams.get("center")).toBe("Shop & Co #1");
    expect(url.searchParams.get("markers")).toBe("Shop & Co #1");
    expect(url.hash).toBe("");
    expect(url.searchParams.get("size")).toBe("640x320");
    expect(url.searchParams.get("scale")).toBe("2");
  });
});
