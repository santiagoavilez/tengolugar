import * as Sentry from "@sentry/nextjs";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import { appRouter, createTRPCClerkContext } from "@acme/api";

import { env } from "~/env";
import { selectAgendaSchedule } from "~/lib/agenda-copilot-config";
import { trpcErrorLog, trpcErrorTags } from "~/lib/trpc-error-log";

// Same-origin requests carry no CORS needs; this only rejects browser requests
// coming from an unexpected origin.
const isAllowedOrigin = (origin: string): boolean => {
  if (env.NEXT_PUBLIC_APP_URL && origin === env.NEXT_PUBLIC_APP_URL) {
    return true;
  }
  // This deployment's own *.vercel.app hosts (previews), never anyone else's.
  const ownHosts = [env.VERCEL_URL, env.VERCEL_BRANCH_URL].filter(Boolean);
  if (ownHosts.some((host) => origin === `https://${host}`)) return true;
  return (
    env.NODE_ENV !== "production" &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
  );
};

const handler = async (req: Request) => {
  const origin = req.headers.get("Origin");

  // Requests without an Origin header are server-to-server: always allowed.
  if (origin && !isAllowedOrigin(origin)) {
    return new Response(null, { status: 403 });
  }

  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () =>
      createTRPCClerkContext(req.headers, selectAgendaSchedule),
    onError({ error, path, input, ctx }) {
      const log = trpcErrorLog(error, path);
      if (!log) return;
      console.error("trpc error", log);
      // The event's message and request are scrubbed in lib/sentry-scrub.ts.
      Sentry.captureException(error, {
        tags: trpcErrorTags(path, input, ctx?.errorTags),
      });
    },
  });
};

export { handler as GET, handler as POST };
