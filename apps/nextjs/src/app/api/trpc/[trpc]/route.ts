import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import { appRouter, createTRPCClerkContext } from "@acme/api";

import { env } from "~/env";

// Same-origin requests carry no CORS needs; this only rejects browser requests
// coming from an unexpected origin.
const isAllowedOrigin = (origin: string): boolean => {
  if (env.NEXT_PUBLIC_APP_URL && origin === env.NEXT_PUBLIC_APP_URL) {
    return true;
  }
  // Preview deployments live on *.vercel.app.
  if (origin.endsWith(".vercel.app")) return true;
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
    createContext: () => createTRPCClerkContext(req.headers),
    onError({ error, path }) {
      console.error(`>>> tRPC Error on '${path}'`, error);
    },
  });
};

export { handler as GET, handler as POST };
