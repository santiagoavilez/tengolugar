import { useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "~/trpc/react";

/** After a booking changes: refetch the days on screen and the income summaries. */
export const useRefreshAgenda = () => {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.booking.day.queryKey() }),
      queryClient.invalidateQueries({
        queryKey: trpc.booking.incomeSummary.queryKey(),
      }),
    ]);
};
