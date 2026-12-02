import { describe, expect, it } from "vitest";

import {
  barberWhatsappUrl,
  bookingMessage,
  bookingWhen,
  mapsUrl,
  normalizedWhatsappUrl,
} from "../public-booking-links";

const BA = "America/Argentina/Buenos_Aires";
const startsAt = new Date("2026-11-09T13:00:00Z"); // Monday 10:00 in Buenos Aires
const endsAt = new Date("2026-11-09T13:30:00Z");

describe("bookingWhen", () => {
  it("writes the day and range in the account zone", () => {
    expect(bookingWhen(startsAt, endsAt, BA)).toBe(
      "Lunes 9 de noviembre · 10:00–10:30",
    );
  });

  it("does not move to another day with a far-away browser zone", () => {
    const late = new Date("2026-11-10T01:30:00Z"); // still Monday 22:30 in Buenos Aires
    expect(bookingWhen(late, new Date(late.getTime() + 1_800_000), BA)).toBe(
      "Lunes 9 de noviembre · 22:30–23:00",
    );
  });
});

it.each(["+54 9 2984 123456", "+54 2984 123456", "2984 123456"])(
  "normalizes %s and escapes manual WhatsApp copy",
  (phone) => {
    expect(normalizedWhatsappUrl(phone, "Seña\nDía & hora")).toBe(
      "https://wa.me/5492984123456?text=Se%C3%B1a%0AD%C3%ADa%20%26%20hora",
    );
  },
);

it("returns no manual link for an invalid number", () => {
  expect(normalizedWhatsappUrl("1234", "Seña")).toBeNull();
  expect(normalizedWhatsappUrl(null, "Seña")).toBeNull();
});

describe("bookingMessage and barberWhatsappUrl", () => {
  it("prefills a greeting with the service and the time", () => {
    const text = bookingMessage({
      barberName: "Manuel Pérez",
      clientName: "Juan",
      serviceName: "Corte",
      startsAt,
      timeZone: BA,
    });
    expect(text).toBe(
      "Hola Manuel! Soy Juan, reservé un turno de Corte para el lunes 9 de noviembre a las 10:00.",
    );
  });

  it("builds a wa.me link with the encoded text, or null without a number", () => {
    const url = barberWhatsappUrl("5492984123456", "Hola Manuel! & más");
    expect(url).toBe(
      "https://wa.me/5492984123456?text=Hola%20Manuel!%20%26%20m%C3%A1s",
    );
    expect(barberWhatsappUrl(null, "x")).toBeNull();
    expect(barberWhatsappUrl("abc", "x")).toBeNull();
  });

  it("opens the chat without text when none is given", () => {
    expect(barberWhatsappUrl("5492984123456")).toBe(
      "https://wa.me/5492984123456",
    );
  });
});

describe("mapsUrl", () => {
  it("searches the address, with the place name when there is one", () => {
    expect(mapsUrl("Barbería Centro", "Roca 123")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Barber%C3%ADa%20Centro%2C%20Roca%20123",
    );
    expect(mapsUrl(null, "Roca 123")).toBe(
      "https://www.google.com/maps/search/?api=1&query=Roca%20123",
    );
    expect(mapsUrl(null, null)).toBeNull();
  });
});

describe("locality directions", () => {
  it("includes the street, city, province and fixed country after the place name", () => {
    expect(
      decodeURIComponent(
        mapsUrl("Centro", "Roca 123", "General Roca", "Río Negro") ?? "",
      ),
    ).toContain("query=Centro, Roca 123, General Roca, Río Negro, Argentina");
  });
  it("keeps the legacy query until both locality fields are filled", () => {
    expect(mapsUrl("Centro", "Roca 123", "", "Río Negro")).toBe(
      mapsUrl("Centro", "Roca 123"),
    );
    expect(mapsUrl("Centro", "Roca 123", "General Roca", null)).toBe(
      mapsUrl("Centro", "Roca 123"),
    );
  });
});
