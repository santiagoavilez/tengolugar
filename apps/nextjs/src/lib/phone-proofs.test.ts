import { beforeEach, expect, it, vi } from "vitest";

import {
  forgetPhoneProof,
  savedPhoneProof,
  savePhoneProof,
} from "./phone-proofs";

beforeEach(() => localStorage.clear());

it("keeps at most twenty proof entries and evicts the oldest", () => {
  const now = new Date("2026-11-15T12:00:00Z");
  for (let i = 0; i < 21; i++)
    savePhoneProof({
      slug: `barber-${i}`,
      phone: "5492984111222",
      token: "p".repeat(43),
      expiresAt: now.getTime() + 1_000,
    });
  expect(
    JSON.parse(localStorage.getItem("turno:phone-proofs") ?? "[]"),
  ).toHaveLength(20);
  expect(savedPhoneProof("barber-0", "5492984111222", now)).toBeUndefined();
  expect(savedPhoneProof("barber-1", "5492984111222", now)).toBe(
    "p".repeat(43),
  );
  expect(savedPhoneProof("barber-20", "5492984111222", now)).toBe(
    "p".repeat(43),
  );
});

it("remembers proof only for its barber and normalized phone until expiry", () => {
  const at = new Date("2026-11-15T12:00:00Z");
  savePhoneProof({
    slug: "manuel",
    phone: "5492984111222",
    token: "p".repeat(43),
    expiresAt: at.getTime() + 1_000,
  });
  expect(savedPhoneProof("manuel", "5492984111222", at)).toBe("p".repeat(43));
  expect(savedPhoneProof("other", "5492984111222", at)).toBeUndefined();
  expect(savedPhoneProof("manuel", "5492984000000", at)).toBeUndefined();
  expect(
    savedPhoneProof("manuel", "5492984111222", new Date(at.getTime() + 1_000)),
  ).toBeUndefined();
  forgetPhoneProof("manuel", "5492984111222");
  expect(savedPhoneProof("manuel", "5492984111222", at)).toBeUndefined();
});

it("ignores malformed or inaccessible storage without breaking booking", () => {
  localStorage.setItem("turno:phone-proofs", "broken");
  expect(savedPhoneProof("manuel", "5492984111222")).toBeUndefined();
  localStorage.setItem(
    "turno:phone-proofs",
    JSON.stringify([
      {
        slug: "manuel",
        phone: "5492984111222",
        token: "p",
        expiresAt: "forever",
      },
    ]),
  );
  expect(savedPhoneProof("manuel", "5492984111222")).toBeUndefined();
  const write = vi
    .spyOn(Storage.prototype, "setItem")
    .mockImplementation(() => {
      throw new Error("disabled");
    });
  expect(() =>
    savePhoneProof({
      slug: "manuel",
      phone: "5492984111222",
      token: "p".repeat(43),
      expiresAt: 0,
    }),
  ).not.toThrow();
  write.mockRestore();
});
