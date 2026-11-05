/** One shift of a day, as the `<input type="time">` values "HH:MM". */
export interface TimeRange {
  start: string;
  end: string;
}

/** Keyed by JS dayOfWeek (0 = Sunday). A closed day has no ranges. */
export type Week = Record<number, TimeRange[]>;

export interface WeeklyRow {
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
}

export interface WeekProblem {
  dayOfWeek: number;
  /** Index of the offending range, or null when the problem is the day as a whole. */
  index: number | null;
  message: string;
}

/** Argentine week: Monday first, Sunday last; `dayOfWeek` is what the API stores. */
export const DAYS = [
  { dayOfWeek: 1, label: "Lunes" },
  { dayOfWeek: 2, label: "Martes" },
  { dayOfWeek: 3, label: "Miércoles" },
  { dayOfWeek: 4, label: "Jueves" },
  { dayOfWeek: 5, label: "Viernes" },
  { dayOfWeek: 6, label: "Sábado" },
  { dayOfWeek: 0, label: "Domingo" },
] as const;

const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const toMinutes = (time: string): number | null => {
  const match = TIME.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
};

export const toTime = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export const emptyWeek = (): Week =>
  Object.fromEntries(DAYS.map((d) => [d.dayOfWeek, []]));

export const weekFromRows = (rows: readonly WeeklyRow[]): Week => {
  const week = emptyWeek();
  for (const row of [...rows].sort((a, b) => a.startMinute - b.startMinute))
    week[row.dayOfWeek]?.push({
      start: toTime(row.startMinute),
      end: toTime(row.endMinute),
    });
  return week;
};

/** API payload: only valid, minute-based rows, sorted by day then start. */
export const rowsFromWeek = (week: Week): WeeklyRow[] =>
  Object.entries(week)
    .flatMap(([day, ranges]) =>
      ranges.flatMap((range) => {
        const startMinute = toMinutes(range.start);
        const endMinute = toMinutes(range.end);
        return startMinute === null || endMinute === null
          ? []
          : [{ dayOfWeek: Number(day), startMinute, endMinute }];
      }),
    )
    .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startMinute - b.startMinute);

export const isSameWeek = (a: Week, b: Week): boolean =>
  JSON.stringify(rowsFromWeek(a)) === JSON.stringify(rowsFromWeek(b));

/** Mirrors the server rules (end > start, no overlap within a day; touching is fine). */
export const validateWeek = (week: Week): WeekProblem[] =>
  DAYS.flatMap(({ dayOfWeek, label }) => {
    const ranges = week[dayOfWeek] ?? [];
    const problems: WeekProblem[] = [];
    const parsed = ranges.map((range, index) => ({
      index,
      start: toMinutes(range.start),
      end: toMinutes(range.end),
    }));
    for (const { index, start, end } of parsed) {
      if (start === null || end === null)
        problems.push({
          dayOfWeek,
          index,
          message: `${label}: completá la hora de inicio y de fin`,
        });
      else if (end <= start)
        problems.push({
          dayOfWeek,
          index,
          message: `${label}: la hora de fin tiene que ser posterior a la de inicio`,
        });
    }
    if (problems.length > 0) return problems;

    const sorted = parsed
      .map((p) => ({ start: p.start ?? 0, end: p.end ?? 0 }))
      .sort((a, b) => a.start - b.start);
    const overlaps = sorted.some((cur, i) => {
      const prev = sorted[i - 1];
      return !!prev && cur.start < prev.end;
    });
    return overlaps
      ? [
          {
            dayOfWeek,
            index: null,
            message: `${label}: los horarios se superponen`,
          },
        ]
      : [];
  });

const copy = (ranges: readonly TimeRange[]): TimeRange[] =>
  ranges.map((r) => ({ ...r }));

/** Monday's ranges to Tuesday-Friday; Saturday and Sunday are left as they are. */
export const copyMondayToWeekdays = (week: Week): Week => {
  const next: Week = { ...week };
  for (const day of [2, 3, 4, 5]) next[day] = copy(week[1] ?? []);
  return next;
};

/** Monday to Saturday, 09:00-13:00 and 16:00-20:00; Sunday closed. */
export const suggestedWeek = (): Week => {
  const week = emptyWeek();
  for (const day of [1, 2, 3, 4, 5, 6])
    week[day] = [
      { start: "09:00", end: "13:00" },
      { start: "16:00", end: "20:00" },
    ];
  return week;
};
