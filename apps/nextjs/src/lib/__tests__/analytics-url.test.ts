import { describe, expect, it } from "vitest";

import { redactUrl } from "../analytics-url";

describe("redactUrl", () => {
  it("hides a client's booking token and drops the query", () => {
    expect(redactUrl("https://tengolugar.com/reserva/abc123XYZ?nuevo=1")).toBe(
      "https://tengolugar.com/reserva/[token]",
    );
  });

  it("redacts relative booking paths while keeping their route shape", () => {
    expect(redactUrl("/reserva/synthetic-booking-token?nuevo=1")).toBe(
      "/reserva/[token]",
    );
  });

  it("drops the query and hash of any other page", () => {
    expect(redactUrl("https://tengolugar.com/agenda?fecha=2026-11-18#x")).toBe(
      "https://tengolugar.com/agenda",
    );
  });

  it("keeps public pages as they are", () => {
    expect(redactUrl("https://tengolugar.com/juan-perez")).toBe(
      "https://tengolugar.com/juan-perez",
    );
  });
});
