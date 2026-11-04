import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Private by default: every route requires a session unless listed here.
// TODO: the public booking routes (customer-facing, no login) get added here
// when they exist; document each one in apps/nextjs/CLAUDE.md.
const isPublicRoute = createRouteMatcher([
  "/",
  "/sign-in(.*)",
  "/offline",
  "/manifest.json",
  "/sw.js",
  // tRPC enforces auth per procedure (publicProcedure / protectedProcedure / orgProcedure).
  "/api/trpc(.*)",
]);

export default clerkMiddleware(async (auth, req) => {
  if (!isPublicRoute(req)) await auth.protect();
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
