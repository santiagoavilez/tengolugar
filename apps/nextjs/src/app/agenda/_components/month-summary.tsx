"use client";

import { useQuery } from "@tanstack/react-query";

import { dayMonth } from "~/lib/schedule-exceptions";
import { useTRPC } from "~/trpc/react";
import { monthRange } from "./attendance-card";
import { IncomeSummary } from "./income-summary";

/** The income of the month that holds `date` ("YYYY-MM-DD", account zone). */
export function MonthSummary(props: { date: string }) {
  const trpc = useTRPC();
  const income = useQuery(
    trpc.booking.incomeSummary.queryOptions(monthRange(props.date)),
  );
  // Secondary info: no skeleton or error banner over the agenda.
  if (!income.data || income.data.clients === 0) return null;
  const { month } = dayMonth(props.date);
  return (
    <IncomeSummary
      label="Resumen del mes"
      title={month.charAt(0).toUpperCase() + month.slice(1)}
      summary={income.data}
    />
  );
}
