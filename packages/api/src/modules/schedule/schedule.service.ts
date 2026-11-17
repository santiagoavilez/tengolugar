import { TRPCError } from "@trpc/server";

import { ScheduleConflictError } from "@acme/db";

import type {
  ExceptionData,
  ScheduleRepository,
  WeeklyRow,
} from "./schedule.repository";

export interface ScheduleServiceDeps {
  repository: ScheduleRepository;
}

// Rows are sorted by start, so any overlap shows up between neighbours.
// Touching rows (09:00-13:00 + 13:00-18:00) are adjacent, not overlapping: allowed.
const assertNoOverlap = (rows: WeeklyRow[]) => {
  const sorted = [...rows].sort(
    (a, b) => a.dayOfWeek - b.dayOfWeek || a.startMinute - b.startMinute,
  );
  sorted.forEach((cur, i) => {
    const prev = sorted[i - 1];
    if (prev?.dayOfWeek === cur.dayOfWeek && cur.startMinute < prev.endMinute) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Los horarios de un mismo día no pueden superponerse",
      });
    }
  });
};

export const createScheduleService = ({ repository }: ScheduleServiceDeps) => {
  const getWeekly = (accountId: string, professionalId: string) =>
    repository.listWeekly(accountId, professionalId);

  const setWeekly = async (
    accountId: string,
    professionalId: string,
    rows: WeeklyRow[],
  ) => {
    assertNoOverlap(rows);
    return repository.replaceWeekly(accountId, professionalId, rows);
  };

  const listExceptions = (
    accountId: string,
    professionalId: string,
    from: Date,
    to: Date,
  ) => repository.listExceptions(accountId, professionalId, from, to);

  const createException = async (
    accountId: string,
    professionalId: string,
    input: ExceptionData,
  ) => {
    try {
      return await repository.insertException(accountId, professionalId, input);
    } catch (error) {
      if (error instanceof ScheduleConflictError)
        throw new TRPCError({
          code: "CONFLICT",
          message: "Ese horario ya tiene un turno o bloqueo",
        });
      throw error;
    }
  };

  const deleteException = async (
    accountId: string,
    professionalId: string,
    id: string,
  ) => {
    const deleted = await repository.deleteException(
      accountId,
      professionalId,
      id,
    );
    if (!deleted) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Excepción no encontrada",
      });
    }
  };

  return {
    getWeekly,
    setWeekly,
    listExceptions,
    createException,
    deleteException,
  };
};
export type ScheduleService = ReturnType<typeof createScheduleService>;
