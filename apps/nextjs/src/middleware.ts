import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

import { isPublicBookingPath } from "~/lib/public-routes";

// Private by default: every route requires a session unless listed here.
// The customer-facing booking pages (/{slug}, /reserva/{token}) are matched
// by `isPublicBookingPath`, which refuses every reserved word.
const isPublicRoute = createRouteMatcher([
  "/",
  "/sign-in(.*)",
  "/offline",
  "/terminos",
  "/privacidad",
  "/empezar",
  // The demo panel entry: it signs in as the demo barber (see `demo.startSession`).
  "/probar",
  "/manifest.json",
  "/robots.txt",
  "/sitemap.xml",
  // Link-preview images: social crawlers carry no session.
  "/api/og(.*)",
  // Public deployment metadata only; clients can check without a session.
  "/api/version",
  "/sw.js",
  // tRPC enforces auth per procedure (publicProcedure / protectedProcedure / orgProcedure).
  "/api/trpc(.*)",
  // Vercel calls crons without a session; each route checks CRON_SECRET itself.
  "/api/cron(.*)",
  // Only the exact customer endpoints accept a booking token without a session.
  // The receipt route scoped by booking ID stays behind the session.
  "/api/deposit-proof",
  "/api/deposit-proof/client",
]);

export default clerkMiddleware(
  async (auth, req) => {
    if (!isPublicRoute(req) && !isPublicBookingPath(req.nextUrl.pathname))
      await auth.protect();
  },
  // auth.protect() sends signed-out users here, not to Clerk's hosted page.
  { signInUrl: "/sign-in" },
);

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
