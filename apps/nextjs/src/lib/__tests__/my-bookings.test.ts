import { beforeEach, describe, expect, it } from "vitest";

import { forgetBooking, saveBooking, savedBookings } from "../my-bookings";

const KEY = "turno:my-bookings";

describe("my bookings (this browser only)", () => {
  beforeEach(() => localStorage.clear());

  it("saves a booking once, newest first, and lists it per barber", () => {
    saveBooking({ token: "a", slug: "manuel" });
    saveBooking({ token: "b", slug: "otro" });
    saveBooking({ token: "c", slug: "manuel" });
    saveBooking({ token: "a", slug: "manuel" });

    expect(savedBookings("manuel")).toEqual([
      { token: "a", slug: "manuel" },
      { token: "c", slug: "manuel" },
    ]);
  });

  it("forgets a booking", () => {
    saveBooking({ token: "a", slug: "manuel" });
    forgetBooking("a");
    expect(savedBookings("manuel")).toEqual([]);
  });

  it("keeps at most 20", () => {
    for (let i = 0; i < 25; i++) saveBooking({ token: `t${i}`, slug: "m" });
    expect(savedBookings("m")).toHaveLength(20);
    expect(savedBookings("m")[0]).toEqual({ token: "t24", slug: "m" });
  });

  it("ignores corrupt or foreign data instead of crashing", () => {
    localStorage.setItem(KEY, "{not json");
    expect(savedBookings("manuel")).toEqual([]);
    localStorage.setItem(
      KEY,
      JSON.stringify([
        { token: 1, slug: "manuel" },
        null,
        { token: "ok", slug: "manuel" },
      ]),
    );
    expect(savedBookings("manuel")).toEqual([{ token: "ok", slug: "manuel" }]);
  });
});
