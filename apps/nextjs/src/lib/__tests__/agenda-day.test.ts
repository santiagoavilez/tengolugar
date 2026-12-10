import { describe, expect, it } from "vitest";

import {
  blockEnd,
  cancellationWhatsappUrl,
  computeWindow,
  dayBounds,
  formatDayTitle,
  formatRange,
  hourMarks,
  intersectsWindow,
  isOutsideOpenHours,
  nowOffsetPx,
  parseDateParam,
  PX_PER_MIN,
  reminderMessage,
  slotTimes,
  spanLayout,
  whatsappUrl,
} from "../agenda-day";

const BA = "America/Argentina/Buenos_Aires";
const SANTIAGO = "America/Santiago";
const z = (iso: string) => new Date(iso);
// Monday 2026-11-09, Buenos Aires (UTC-3): local midnight is 03:00Z.
const span = (from: string, to: string) => ({
  startsAt: z(`2026-11-09T${from}:00Z`),
  endsAt: z(`2026-11-09T${to}:00Z`),
});
const { start: dayStart, end: dayEnd } = dayBounds("2026-11-09", BA);

describe("cancellationWhatsappUrl", () => {
  const args = {
    clientName: "Juan",
    professionalName: "Estudio Centro",
    startsAt: span("13:00", "13:30").startsAt,
    timeZone: BA,
    reason: "Cambio de horario",
    bookingLink: "https://tengolugar.com/estudio-centro",
  };

  it.each(["011 15-1234-5678", "+54 9 11 1234 5678"])(
    "normalizes %s and prepares the local time, reason and rebooking link",
    (phone) => {
      const url = new URL(cancellationWhatsappUrl({ ...args, phone }) ?? "");
      expect(url.origin + url.pathname).toBe("https://wa.me/5491112345678");
      expect(url.searchParams.get("text")).toBe(
        "Hola Juan, se canceló tu turno con Estudio Centro del lunes 9 de noviembre a las 10:00. Motivo: Cambio de horario\nPara reservar otro turno: https://tengolugar.com/estudio-centro",
      );
    },
  );

  it("omits an absent reason and does not link an invalid or masked phone", () => {
    const url = new URL(
      cancellationWhatsappUrl({
        ...args,
        phone: "011 15-1234-5678",
        reason: undefined,
      }) ?? "",
    );
    expect(url.searchParams.get("text")).not.toContain("Motivo:");
    for (const phone of [null, "1234", "•••••••••678"])
      expect(cancellationWhatsappUrl({ ...args, phone })).toBeNull();
  });
});

describe("parseDateParam", () => {
  it("keeps a real date and falls back to today for anything else", () => {
    expect(parseDateParam("2026-11-09", "2026-11-05")).toBe("2026-11-09");
    for (const bad of [null, undefined, "", "hoy", "2026-13-01", "2026-02-30"])
      expect(parseDateParam(bad, "2026-11-05")).toBe("2026-11-05");
  });
});

describe("formatDayTitle", () => {
  it("prefixes today and capitalises other days", () => {
    expect(formatDayTitle("2026-11-05", "2026-11-05")).toBe(
      "Hoy · jueves 5 de noviembre",
    );
    expect(formatDayTitle("2026-11-09", "2026-11-05")).toBe(
      "Lunes 9 de noviembre",
    );
  });
});

describe("dayBounds", () => {
  it("is the local day in the account zone, DST aware", () => {
    expect(dayBounds("2026-11-09", BA)).toEqual({
      start: z("2026-11-09T03:00:00Z"),
      end: z("2026-11-10T03:00:00Z"),
    });
    const hours = (d: string) => {
      const b = dayBounds(d, SANTIAGO);
      return (b.end.getTime() - b.start.getTime()) / 3_600_000;
    };
    expect(hours("2026-04-04")).toBe(25);
    expect(hours("2026-09-06")).toBe(23);
    expect(hours("2026-07-01")).toBe(24);
  });
});

describe("computeWindow", () => {
  const win = (open: ReturnType<typeof span>[], extra = []) =>
    computeWindow(open, extra, dayStart, dayEnd);

  it("runs from one hour before the first opening to one hour after the last close", () => {
    expect(win([span("12:00", "16:00"), span("19:00", "23:00")])).toEqual({
      startMin: 480,
      endMin: 1260,
    });
  });

  it("rounds outwards to whole hours", () => {
    expect(win([span("12:30", "16:20")])).toEqual({
      startMin: 480,
      endMin: 900,
    });
  });

  it("defaults to 08:00-21:00 when the day has no open hours", () => {
    expect(win([])).toEqual({ startMin: 480, endMin: 1260 });
  });

  it("clamps to the day", () => {
    const fullDay = { startsAt: dayStart, endsAt: dayEnd };
    expect(win([fullDay])).toEqual({ startMin: 0, endMin: 1440 });
  });

  it("grows to show a booking outside the open hours", () => {
    expect(win([], [span("10:15", "10:45")] as never)).toEqual({
      startMin: 420,
      endMin: 1260,
    });
    expect(
      win([span("12:00", "16:00")], [span("23:30", "23:50")] as never),
    ).toMatchObject({ endMin: 1260 });
  });
});

describe("layout", () => {
  const window = { startMin: 480, endMin: 1260 };

  it("positions a span by its start and duration", () => {
    expect(spanLayout(span("13:00", "14:00"), dayStart, window)).toEqual({
      top: 120 * PX_PER_MIN,
      height: 60 * PX_PER_MIN,
    });
  });

  it("keeps short items tappable and clips to the window", () => {
    expect(
      spanLayout(span("12:00", "12:15"), dayStart, window).height,
    ).toBeGreaterThanOrEqual(28);
    const clipped = spanLayout(span("08:00", "13:00"), dayStart, window);
    expect(clipped.top).toBe(0);
  });

  it("tells whether a span shows in the window (touching an edge does not)", () => {
    // Window 08:00-21:00 local = 11:00Z-24:00Z.
    expect(intersectsWindow(span("08:00", "09:00"), dayStart, window)).toBe(
      false,
    );
    expect(intersectsWindow(span("09:00", "11:00"), dayStart, window)).toBe(
      false,
    );
    expect(intersectsWindow(span("10:00", "12:00"), dayStart, window)).toBe(
      true,
    );
    expect(intersectsWindow(span("13:00", "14:00"), dayStart, window)).toBe(
      true,
    );
  });

  it("keeps slot instants unique and hour labels unique on a fall-back day", () => {
    const { start, end } = dayBounds("2026-04-04", SANTIAGO);
    expect(end.getTime() - start.getTime()).toBe(25 * 3_600_000);
    const all = { startMin: 0, endMin: 1500 };
    const slots = slotTimes(start, all, 30, SANTIAGO);
    const labels = slots.map((s) => s.label);
    expect(new Set(labels).size).toBeLessThan(labels.length);
    expect(new Set(slots.map((s) => s.at.getTime())).size).toBe(slots.length);
    const marks = hourMarks("2026-04-04", SANTIAGO, start, all).map(
      (m) => m.label,
    );
    expect(new Set(marks).size).toBe(marks.length);
  });

  it("lists the whole hours inside the window", () => {
    const marks = hourMarks("2026-11-09", BA, dayStart, window);
    expect(marks[0]).toEqual({ top: 0, label: "08:00" });
    expect(marks.at(-1)?.label).toBe("20:00");
    expect(marks).toHaveLength(13);
  });

  it("builds one slot per step with the right instant and label", () => {
    const slots = slotTimes(dayStart, window, 30, BA);
    expect(slots[0]).toMatchObject({
      label: "08:00",
      top: 0,
      height: 30 * PX_PER_MIN,
    });
    expect(slots[0]?.at).toEqual(z("2026-11-09T11:00:00Z"));
    expect(slots).toHaveLength(26);
    expect(slots.at(-1)?.label).toBe("20:30");
  });

  it("aligns slots to local midnight for a 15 minute step", () => {
    const slots = slotTimes(dayStart, { startMin: 490, endMin: 550 }, 15, BA);
    expect(slots.map((s) => s.label)).toEqual([
      "08:15",
      "08:30",
      "08:45",
      "09:00",
    ]);
  });

  it("labels hours by the wall clock on a DST day, skipping the hour that does not exist", () => {
    // Santiago 2026-09-06: 00:00 does not exist, the day starts at 01:00 local.
    const { start, end } = dayBounds("2026-09-06", SANTIAGO);
    expect(end.getTime() - start.getTime()).toBe(23 * 3_600_000);
    const marks = hourMarks("2026-09-06", SANTIAGO, start, {
      startMin: 0,
      endMin: 1380,
    });
    expect(marks.map((m) => m.label)).not.toContain("00:00");
    expect(marks[0]).toEqual({ top: 0, label: "01:00" });
    expect(marks.find((m) => m.label === "12:00")?.top).toBe(660 * PX_PER_MIN);
  });
});

describe("nowOffsetPx", () => {
  const window = { startMin: 480, endMin: 1260 };
  it("is the pixel offset of now inside the window, null outside it", () => {
    expect(
      nowOffsetPx(z("2026-11-09T13:00:00Z"), dayStart, dayEnd, window),
    ).toBe(120 * PX_PER_MIN);
    expect(
      nowOffsetPx(z("2026-11-09T09:00:00Z"), dayStart, dayEnd, window),
    ).toBeNull();
    expect(
      nowOffsetPx(z("2026-11-10T13:00:00Z"), dayStart, dayEnd, window),
    ).toBeNull();
  });
});

describe("isOutsideOpenHours", () => {
  const open = [span("12:00", "16:00"), span("19:00", "23:00")];
  it("is false only when the range fits inside one open range", () => {
    expect(isOutsideOpenHours(span("12:00", "12:30"), open)).toBe(false);
    expect(isOutsideOpenHours(span("15:30", "16:00"), open)).toBe(false);
    expect(isOutsideOpenHours(span("15:30", "16:30"), open)).toBe(true);
    expect(isOutsideOpenHours(span("16:00", "16:30"), open)).toBe(true);
    expect(isOutsideOpenHours(span("12:00", "12:30"), [])).toBe(true);
  });
});

describe("blockEnd", () => {
  const start = z("2026-11-09T13:00:00Z");
  it("adds the chosen duration, or runs to the end of the day", () => {
    expect(blockEnd(start, "30", dayEnd)).toEqual(z("2026-11-09T13:30:00Z"));
    expect(blockEnd(start, "60", dayEnd)).toEqual(z("2026-11-09T14:00:00Z"));
    expect(blockEnd(start, "120", dayEnd)).toEqual(z("2026-11-09T15:00:00Z"));
    expect(blockEnd(start, "rest", dayEnd)).toEqual(dayEnd);
  });
});

describe("labels", () => {
  it("formats a range in the account zone", () => {
    expect(
      formatRange(
        span("13:00", "13:45").startsAt,
        span("13:00", "13:45").endsAt,
        BA,
      ),
    ).toBe("10:00–10:45");
  });

  it("builds a wa.me link from the digits of a phone, or null", () => {
    expect(whatsappUrl("5492984123456")).toBe("https://wa.me/5492984123456");
    expect(whatsappUrl("+54 9 2984 12-3456")).toBe(
      "https://wa.me/5492984123456",
    );
    expect(whatsappUrl("  ")).toBeNull();
    expect(whatsappUrl(null)).toBeNull();
    expect(whatsappUrl("549298412••••")).toBeNull();
  });

  it("adds an encoded text to the wa.me link", () => {
    expect(whatsappUrl("+54 9 2984 12-3456", "Hola Juan! & más")).toBe(
      "https://wa.me/5492984123456?text=Hola%20Juan!%20%26%20m%C3%A1s",
    );
    expect(whatsappUrl(null, "Hola")).toBeNull();
  });

  it("writes the plan's reminder, saying hoy or mañana only when it is today or tomorrow", () => {
    const args = {
      clientName: "Juan",
      serviceName: "Corte",
      professionalName: "Santi",
      startsAt: new Date("2026-11-09T13:00:00Z"), // Monday 10:00 local
      timeZone: BA,
    };

    expect(
      reminderMessage({ ...args, now: new Date("2026-11-08T13:00:00Z") }),
    ).toBe(
      "Hola Juan, te recuerdo tu turno de Corte mañana lunes 9 de noviembre a las 10:00 con Santi. ¿Confirmás? Respondé SÍ o NO PUEDO.",
    );
    // Booked too late for the cron: the barber reminds the same day.
    expect(
      reminderMessage({ ...args, now: new Date("2026-11-09T11:00:00Z") }),
    ).toContain("turno de Corte hoy lunes 9 de noviembre a las 10:00");
    // Sunday 22:30 local is still the day before; the UTC date is not.
    expect(
      reminderMessage({ ...args, now: new Date("2026-11-09T01:30:00Z") }),
    ).toContain("mañana lunes 9 de noviembre");
    expect(
      reminderMessage({
        ...args,
        clientName: null,
        now: new Date("2026-11-05T13:00:00Z"),
      }),
    ).toBe(
      "Hola, te recuerdo tu turno de Corte el lunes 9 de noviembre a las 10:00 con Santi. ¿Confirmás? Respondé SÍ o NO PUEDO.",
    );
    // The barber's name still loading: no dangling "con".
    expect(
      reminderMessage({
        ...args,
        professionalName: "",
        now: new Date("2026-11-08T13:00:00Z"),
      }),
    ).toMatch(/a las 10:00\. ¿Confirmás\?/);
  });
});
