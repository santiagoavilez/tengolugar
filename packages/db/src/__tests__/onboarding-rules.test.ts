import { describe, expect, it } from "vitest";

import {
  normalizeArgentineWhatsapp,
  RESERVED_SLUGS,
  SLUG_MAX_LENGTH,
  slugify,
  slugProblem,
} from "../onboarding-rules";

describe("slugify", () => {
  it.each([
    ["Manuel Pérez", "manuel-perez"],
    ["  Ciro  ", "ciro"],
    ["Ñandú Gómez", "nandu-gomez"],
    ["Juan_Carlos!! Díaz", "juan-carlos-diaz"],
    ["---", ""],
  ])("turns %j into %j", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });

  it("caps the length and never ends with a hyphen", () => {
    const slug = slugify("a".repeat(39) + " bbbbbb");
    expect(slug.length).toBeLessThanOrEqual(SLUG_MAX_LENGTH);
    expect(slug.endsWith("-")).toBe(false);
  });
});

describe("slugProblem", () => {
  it("accepts a valid slug", () => {
    expect(slugProblem("ciro-2")).toBeNull();
  });
  it.each(["", "Ciro", "ciro perez", "ciro!", "a".repeat(41)])(
    "flags %j as invalid",
    (slug) => {
      expect(slugProblem(slug)).toBe("invalid");
    },
  );
  it("flags every reserved slug", () => {
    for (const slug of RESERVED_SLUGS.filter((s) => /^[a-z0-9-]+$/.test(s))) {
      expect(slugProblem(slug)).toBe("reserved");
    }
  });
  it("reserves the app routes and the planned ones", () => {
    expect(RESERVED_SLUGS).toEqual(
      expect.arrayContaining([
        "agenda",
        "sign-in",
        "sign-up",
        "api",
        "offline",
        "admin",
        "app",
        "manifest.json",
        "robots.txt",
        "sw.js",
        "reserva",
        "_next",
        "ayuda",
        "precios",
        "terminos",
        "privacidad",
        "cuenta",
        "perfil",
        // Shop pages: /barberia/{shop}/barbero/{barber} (ADR 0003).
        "barberia",
      ]),
    );
  });
});

describe("normalizeArgentineWhatsapp", () => {
  it.each([
    ["2984 123456", "5492984123456"],
    ["298-4123456", "5492984123456"],
    ["02984 123456", "5492984123456"],
    ["+54 9 2984 123456", "5492984123456"],
    ["+54 2984 123456", "5492984123456"],
    ["549 2984 123456", "5492984123456"],
    ["9 2984 123456", "5492984123456"],
    ["(011) 5555-5555", "5491155555555"],
    ["+54 9 11 5555 5555", "5491155555555"],
    ["5492984123456", "5492984123456"],
  ])("normalizes %j to %j", (input, expected) => {
    expect(normalizeArgentineWhatsapp(input)).toBe(expected);
  });

  it.each([
    "",
    "abc",
    "123",
    "0298 15 4123456", // still has the local 15
    "2984 12345", // 9 digits
    "+57 300 1234567", // not Argentina
  ])("rejects %j", (input) => {
    expect(normalizeArgentineWhatsapp(input)).toBeNull();
  });
});
