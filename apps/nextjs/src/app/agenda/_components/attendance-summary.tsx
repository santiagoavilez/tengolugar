"use client";

import { useQuery } from "@tanstack/react-query";

import { todayIn } from "~/lib/schedule-exceptions";
import { useTRPC } from "~/trpc/react";
import { AttendanceCard, monthRange } from "./attendance-card";

/** Queries the current month (in the account zone) for the card. */
export function AttendanceSummary(props: { timeZone: string }) {
  const trpc = useTRPC();
  const stats = useQuery(
    trpc.booking.attendanceStats.queryOptions(
      monthRange(todayIn(new Date(), props.timeZone)),
    ),
  );
  // Secondary info: no skeleton or error banner over the agenda.
  if (!stats.data) return null;
  return <AttendanceCard stats={stats.data} />;
}
