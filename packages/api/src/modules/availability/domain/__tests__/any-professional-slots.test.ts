import { describe, expect, it } from "vitest";

import type { ProfessionalAvailabilityInput } from "../types";
import { computeAnyProfessionalSlots } from "../any-professional-slots";
import { baAt, buildInput, hm, iso, MONDAY_DOW, nth } from "./helpers";

const shift = (from: string, to: string) => [
  { dayOfWeek: MONDAY_DOW, startMinute: hm(from), endMinute: hm(to) },
];

const barber = (
  professionalId: string,
  price: number,
  availability: Partial<ProfessionalAvailabilityInput>,
) => ({ professionalId, price, availability: buildInput(availability) });

const ids = (candidates: { professionalId: string }[]) =>
  candidates.map((c) => c.professionalId);

describe("computeAnyProfessionalSlots", () => {
  it("returns an empty list for empty input", () => {
    expect(computeAnyProfessionalSlots([])).toEqual([]);
  });

  it("returns the union of slots across barbers, sorted by start", () => {
    const result = computeAnyProfessionalSlots([
      barber("b", 100, { weeklySchedule: shift("10:00", "11:00") }),
      barber("a", 100, { weeklySchedule: shift("09:00", "10:00") }),
    ]);
    expect(result.map((s) => iso(s.startsAt))).toEqual([
      iso(baAt("09:00")),
      iso(baAt("09:30")),
      iso(baAt("10:00")),
      iso(baAt("10:30")),
    ]);
    expect(ids(nth(result, 0).candidates)).toEqual(["a"]);
    expect(ids(nth(result, 2).candidates)).toEqual(["b"]);
  });

  it("merges barbers sharing a start time, candidates ordered by professionalId", () => {
    const result = computeAnyProfessionalSlots([
      barber("zed", 100, { weeklySchedule: shift("09:00", "09:30") }),
      barber("amy", 100, { weeklySchedule: shift("09:00", "09:30") }),
    ]);
    expect(result).toHaveLength(1);
    expect(ids(nth(result, 0).candidates)).toEqual(["amy", "zed"]);
  });

  it("keeps each candidate end time and price when durations differ", () => {
    const result = computeAnyProfessionalSlots([
      barber("fast", 80, {
        durationMin: 30,
        weeklySchedule: shift("09:00", "10:00"),
      }),
      barber("slow", 120, {
        durationMin: 60,
        weeklySchedule: shift("09:00", "10:00"),
      }),
    ]);
    expect(iso(nth(result, 0).startsAt)).toBe(iso(baAt("09:00")));
    expect(nth(result, 0).candidates).toEqual([
      { professionalId: "fast", endsAt: baAt("09:30"), price: 80 },
      { professionalId: "slow", endsAt: baAt("10:00"), price: 120 },
    ]);
    // 09:30 only fits the 30-minute barber.
    expect(ids(nth(result, 1).candidates)).toEqual(["fast"]);
  });

  it("a barber without availability contributes nothing", () => {
    const result = computeAnyProfessionalSlots([
      barber("off", 100, { weeklySchedule: [] }),
      barber("on", 100, { weeklySchedule: shift("09:00", "09:30") }),
    ]);
    expect(result).toHaveLength(1);
    expect(ids(nth(result, 0).candidates)).toEqual(["on"]);
  });

  it("drops a busy barber from a slot but keeps the free one", () => {
    const result = computeAnyProfessionalSlots([
      barber("busy", 100, {
        weeklySchedule: shift("09:00", "09:30"),
        bookings: [
          {
            startsAt: baAt("09:00"),
            endsAt: baAt("09:30"),
            status: "confirmed",
            holdExpiresAt: null,
          },
        ],
      }),
      barber("free", 100, { weeklySchedule: shift("09:00", "09:30") }),
    ]);
    expect(ids(nth(result, 0).candidates)).toEqual(["free"]);
  });
});
