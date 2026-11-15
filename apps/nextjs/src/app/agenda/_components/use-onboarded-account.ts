import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "~/trpc/react";

/**
 * The signed-in barber's account for a panel sub-screen. Those screens belong
 * to an onboarded barber: anyone else is sent to `/agenda`, where onboarding starts.
 */
export const useOnboardedAccount = () => {
  const trpc = useTRPC();
  const router = useRouter();
  const me = useQuery(trpc.account.me.queryOptions());

  const notOnboarded = me.isSuccess && !me.data;
  useEffect(() => {
    if (notOnboarded) router.replace("/agenda");
  }, [notOnboarded, router]);

  return { me, notOnboarded };
};
