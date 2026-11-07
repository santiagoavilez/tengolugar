"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Skeleton } from "@acme/ui/skeleton";
import { toast } from "@acme/ui/toast";

import type { ExceptionValue } from "~/lib/schedule-exceptions";
import type { Week } from "~/lib/schedule-week";
import { addDays, todayIn, zonedInstant } from "~/lib/schedule-exceptions";
import {
  isSameWeek,
  rowsFromWeek,
  validateWeek,
  weekFromRows,
} from "~/lib/schedule-week";
import { errorMessage } from "~/lib/trpc-error";
import { useTRPC } from "~/trpc/react";
import { AgendaNav } from "../agenda-nav";
import { SettingsHeader } from "../settings/settings-header";
import { ExceptionFormDialog } from "./exception-form-dialog";
import { ExceptionList } from "./exception-list";
import { WeekEditor } from "./week-editor";

const DEFAULT_TIMEZONE = "America/Argentina/Buenos_Aires";
const HORIZON_DAYS = 90;
const TICK_MS = 60_000;

export function ScheduleContainer() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  const me = useQuery(trpc.account.me.queryOptions());
  const enabled = !!me.data;
  const timeZone = me.data?.account.timezone ?? DEFAULT_TIMEZONE;

  // Re-read the clock every minute and when the tab is shown again, so
  // "today" and the 90-day window follow local midnight.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const timer = setInterval(tick, TICK_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  const today = todayIn(now, timeZone);

  // Stable across renders (changes only at midnight): the range is part of the query key.
  const range = useMemo(
    () => ({
      from: zonedInstant(today, "00:00", timeZone),
      to: zonedInstant(addDays(today, HORIZON_DAYS), "00:00", timeZone),
    }),
    [today, timeZone],
  );

  const weekly = useQuery(
    trpc.schedule.getWeekly.queryOptions(undefined, { enabled }),
  );
  const exceptions = useQuery(
    trpc.schedule.listExceptions.queryOptions(
      { from: range.from, to: range.to },
      { enabled },
    ),
  );

  // Draft = unsaved edits; until the barber edits, the server week is shown.
  const [draft, setDraft] = useState<Week | null>(null);
  const [adding, setAdding] = useState(false);

  const notOnboarded = me.isSuccess && !me.data;
  useEffect(() => {
    if (notOnboarded) router.replace("/agenda");
  }, [notOnboarded, router]);

  const onError = (error: Parameters<typeof errorMessage>[0]) =>
    toast.error(errorMessage(error));

  const saveWeek = useMutation(
    trpc.schedule.setWeekly.mutationOptions({
      onSuccess: async () => {
        toast.success("Horarios guardados");
        await queryClient.invalidateQueries({
          queryKey: trpc.schedule.getWeekly.queryKey(),
        });
        setDraft(null);
      },
      onError,
    }),
  );
  const refreshExceptions = () =>
    queryClient.invalidateQueries({
      queryKey: trpc.schedule.listExceptions.queryKey(),
    });
  const create = useMutation(
    trpc.schedule.createException.mutationOptions({
      onSuccess: async () => {
        setAdding(false);
        toast.success("Agregado a tus días libres");
        await refreshExceptions();
      },
      onError,
    }),
  );
  const remove = useMutation(
    trpc.schedule.deleteException.mutationOptions({
      onSuccess: async () => {
        toast.success("Eliminado");
        await refreshExceptions();
      },
      onError,
    }),
  );

  const loading =
    me.isPending || notOnboarded || weekly.isPending || exceptions.isPending;
  const failed = weekly.isError || exceptions.isError;

  const saved = weekly.data ? weekFromRows(weekly.data) : null;
  const week = draft ?? saved;
  const dirty = !!draft && !!saved && !isSameWeek(draft, saved);

  const submitException = (value: ExceptionValue) =>
    create.mutate({
      kind: value.kind,
      startsAt: value.startsAt,
      endsAt: value.endsAt,
      note: value.note,
    });

  return (
    <>
      <SettingsHeader title="Horarios" />
      <AgendaNav current="ajustes" />
      {loading ? (
        <Skeleton className="h-72 w-full" />
      ) : failed || !week ? (
        <p role="alert" className="text-destructive">
          No pudimos cargar tus horarios. Probá de nuevo en un rato.
        </p>
      ) : (
        <>
          <WeekEditor
            week={week}
            problems={validateWeek(week)}
            dirty={dirty}
            isPending={saveWeek.isPending}
            onChange={setDraft}
            onSave={() => saveWeek.mutate({ rows: rowsFromWeek(week) })}
          />
          <ExceptionList
            exceptions={exceptions.data}
            timeZone={timeZone}
            now={now}
            onAdd={() => setAdding(true)}
            onDelete={(id) => remove.mutate({ id })}
          />
        </>
      )}
      <ExceptionFormDialog
        open={adding}
        onOpenChange={setAdding}
        timeZone={timeZone}
        today={today}
        isPending={create.isPending}
        onSubmit={submitException}
      />
    </>
  );
}
