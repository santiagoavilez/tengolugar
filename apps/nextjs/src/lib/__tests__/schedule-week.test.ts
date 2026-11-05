import { describe, expect, it } from "vitest";

import {
  copyMondayToWeekdays,
  DAYS,
  emptyWeek,
  isSameWeek,
  rowsFromWeek,
  suggestedWeek,
  toMinutes,
  toTime,
  validateWeek,
  weekFromRows,
} from "../schedule-week";

describe("days", () => {
  it("lists Monday first and Sunday last, with the JS dayOfWeek of each", () => {
    expect(DAYS.map((d) => [d.label, d.dayOfWeek])).toEqual([
      ["Lunes", 1],
      ["Martes", 2],
      ["Miércoles", 3],
      ["Jueves", 4],
      ["Viernes", 5],
      ["Sábado", 6],
      ["Domingo", 0],
    ]);
  });
});

describe("time conversion", () => {
  it("round-trips HH:MM and minutes", () => {
    expect(toMinutes("09:30")).toBe(570);
    expect(toTime(570)).toBe("09:30");
    expect(toTime(0)).toBe("00:00");
  });
  it("rejects blanks and garbage", () => {
    expect(toMinutes("")).toBeNull();
    expect(toMinutes("25:00")).toBeNull();
    expect(toMinutes("abc")).toBeNull();
  });
});

describe("week <-> rows", () => {
  it("maps API rows to a form and back, sorted", () => {
    const rows = [
      { dayOfWeek: 0, startMinute: 600, endMinute: 720 },
      { dayOfWeek: 1, startMinute: 960, endMinute: 1200 },
      { dayOfWeek: 1, startMinute: 540, endMinute: 780 },
    ];
    const week = weekFromRows(rows);
    expect(week[1]).toEqual([
      { start: "09:00", end: "13:00" },
      { start: "16:00", end: "20:00" },
    ]);
    expect(week[0]).toEqual([{ start: "10:00", end: "12:00" }]);
    expect(week[2]).toEqual([]);
    expect(rowsFromWeek(week)).toEqual([
      { dayOfWeek: 0, startMinute: 600, endMinute: 720 },
      { dayOfWeek: 1, startMinute: 540, endMinute: 780 },
      { dayOfWeek: 1, startMinute: 960, endMinute: 1200 },
    ]);
  });
  it("compares weeks regardless of range order", () => {
    const a = weekFromRows([
      { dayOfWeek: 1, startMinute: 540, endMinute: 600 },
      { dayOfWeek: 1, startMinute: 700, endMinute: 800 },
    ]);
    const b = { ...a, 1: [...(a[1] ?? [])].reverse() };
    expect(isSameWeek(a, b)).toBe(true);
    expect(isSameWeek(a, emptyWeek())).toBe(false);
  });
});

describe("validateWeek", () => {
  it("accepts a split shift and touching ranges", () => {
    const week = emptyWeek();
    week[1] = [
      { start: "09:00", end: "13:00" },
      { start: "13:00", end: "18:00" },
    ];
    expect(validateWeek(week)).toEqual([]);
  });
  it("flags end <= start naming the day and range", () => {
    const week = emptyWeek();
    week[2] = [{ start: "18:00", end: "09:00" }];
    expect(validateWeek(week)).toEqual([
      {
        dayOfWeek: 2,
        index: 0,
        message:
          "Martes: la hora de fin tiene que ser posterior a la de inicio",
      },
    ]);
  });
  it("flags blank times", () => {
    const week = emptyWeek();
    week[6] = [{ start: "", end: "13:00" }];
    expect(validateWeek(week)[0]?.message).toBe(
      "Sábado: completá la hora de inicio y de fin",
    );
  });
  it("flags overlaps within a day, in any order", () => {
    const week = emptyWeek();
    week[4] = [
      { start: "16:00", end: "20:00" },
      { start: "09:00", end: "17:00" },
    ];
    expect(validateWeek(week)).toEqual([
      {
        dayOfWeek: 4,
        index: null,
        message: "Jueves: los horarios se superponen",
      },
    ]);
  });
  it("does not report overlaps across different days", () => {
    const week = emptyWeek();
    week[1] = [{ start: "09:00", end: "18:00" }];
    week[2] = [{ start: "09:00", end: "18:00" }];
    expect(validateWeek(week)).toEqual([]);
  });
});

describe("helpers", () => {
  it("copies Monday to Tuesday-Friday and leaves Saturday and Sunday alone", () => {
    const week = emptyWeek();
    week[1] = [
      { start: "09:00", end: "13:00" },
      { start: "16:00", end: "20:00" },
    ];
    week[6] = [{ start: "10:00", end: "12:00" }];
    const copied = copyMondayToWeekdays(week);
    for (const d of [2, 3, 4, 5]) expect(copied[d]).toEqual(week[1]);
    expect(copied[6]).toEqual([{ start: "10:00", end: "12:00" }]);
    expect(copied[0]).toEqual([]);
    expect(copied[2]).not.toBe(week[1]);
  });
  it("suggests Monday to Saturday, split shift, Sunday closed", () => {
    const week = suggestedWeek();
    for (const d of [1, 2, 3, 4, 5, 6])
      expect(week[d]).toEqual([
        { start: "09:00", end: "13:00" },
        { start: "16:00", end: "20:00" },
      ]);
    expect(week[0]).toEqual([]);
  });
});
