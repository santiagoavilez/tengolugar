import type { TimeRange } from "./types";

// Half-open ranges: whatever the blockers leave of `range`, in order.
export const subtractRanges = (
  range: TimeRange,
  blockers: TimeRange[],
): TimeRange[] =>
  blockers
    .filter((b) => b.startsAt < range.endsAt && b.endsAt > range.startsAt)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
    .reduce<TimeRange[]>(
      (free, b) =>
        free.flatMap((r) => {
          if (b.startsAt >= r.endsAt || b.endsAt <= r.startsAt) return [r];
          const parts: TimeRange[] = [];
          if (b.startsAt > r.startsAt)
            parts.push({ startsAt: r.startsAt, endsAt: b.startsAt });
          if (b.endsAt < r.endsAt)
            parts.push({ startsAt: b.endsAt, endsAt: r.endsAt });
          return parts;
        }),
      [range],
    );
