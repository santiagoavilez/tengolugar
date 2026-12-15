/**
 * tRPC server setup: context, initialization and the procedure builders.
 *
 * You rarely need to edit this file. Touch it only to change the request
 * context or to add a new kind of procedure/middleware.
 */
import type { SignedInAuthObject } from "@clerk/backend/internal";
import { auth as clerkAuth } from "@clerk/nextjs/server";
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";

import type { AccountAccess, PaidPlan } from "@acme/db/access-rules";
import { planOf } from "@acme/db/access-rules";
import { db } from "@acme/db/client";

import type { Capability } from "./auth/capabilities";
import { AccessExpiredError, assertAccess } from "./auth/access";
import { hasCapability } from "./auth/capabilities";
import { isAdminUser } from "./lib/admin";
import { isDemoUser } from "./lib/demo";
import { createAccountRepository } from "./modules/account/account.repository";
import { clientIp } from "./modules/rate-limit/rate-limit.service";

/**
 * 1. CONTEXT
 *
 * Built per request. `auth` is the Clerk session; `db` is the Drizzle client.
 * The tenant is an Account (`account.id`), resolved server-side from the Clerk
 * user (individual barber) or organization (shop), never from client input.
 * `auth.orgId` identifies a SHOP account only; every query must be scoped by
 * the resolved `accountId`. `ip` is the visitor's address (null when the call
 * does not come from an HTTP request), used only by the abuse limits.
 * `errorTags` collects opaque ids (never client data) the middlewares resolve,
 * so the app's error tracking can say whose call failed.
 */
export interface TRPCContext {
  auth: Awaited<ReturnType<typeof clerkAuth>>;
  db: typeof db;
  ip: string | null;
  errorTags?: Record<string, string>;
}

export const createTRPCClerkContext = async (
  headers?: Headers,
): Promise<TRPCContext> => {
  return {
    auth: await clerkAuth(),
    db,
    ip: clientIp(headers),
    errorTags: {},
  };
};

/**
 * 2. INITIALIZATION
 */
const t = initTRPC.context<TRPCContext>().create({
  transformer: superjson,
  errorFormatter: ({ shape, error }) => ({
    ...shape,
    data: {
      ...shape.data,
      zodError: error.cause instanceof ZodError ? error.cause.flatten() : null,
      reason:
        error.cause instanceof AccessExpiredError ? error.cause.reason : null,
    },
  }),
});

/**
 * Server-side caller factory.
 * @see https://trpc.io/docs/server/server-side-calls
 */
export const createCallerFactory = t.createCallerFactory;

/**
 * 3. ROUTER & PROCEDURES
 */
export const createTRPCRouter = t.router;

/**
 * Public (unauthenticated) procedure. Session data is still available in the
 * context when the caller happens to be signed in.
 */
export const publicProcedure = t.procedure;

interface BaseContext {
  auth: SignedInAuthObject;
}

const authMiddleware = t.middleware<BaseContext>(({ ctx, next }) => {
  if (!ctx.auth.userId) {
    throw new TRPCError({ code: "UNAUTHORIZED" });
  }

  return next({ ctx: { ...ctx, auth: ctx.auth } });
});

/**
 * Protected procedure: requires a signed-in user.
 */
export const protectedProcedure = t.procedure.use(authMiddleware);

/**
 * Refuses the demo barber (`/probar`): every visitor shares that session, so
 * whatever shows on the public page or reaches a device stays out of reach.
 * Hours and bookings stay open: they are what the demo shows.
 */
const refuseDemo = (clerkUserId: string) => {
  if (isDemoUser(clerkUserId))
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Esto no se puede cambiar en la demo",
    });
};

/** `protectedProcedure` that the demo barber cannot call. */
export const nonDemoProtectedProcedure = protectedProcedure.use(
  ({ ctx, next }) => {
    refuseDemo(ctx.auth.userId);
    return next();
  },
);

/**
 * Capability gate. Requires (1) an active organization and (2) that the
 * session's org role (`ctx.auth.orgRole`, provided by Clerk server-side) is
 * allowed to run the capability. The policy lives ONLY in
 * `auth/capabilities.ts`; this middleware decides nothing by itself.
 */
const orgCapabilityMiddleware = (capability: Capability) =>
  t.middleware<BaseContext>(({ ctx, next }) => {
    if (!ctx.auth.userId) {
      throw new TRPCError({ code: "UNAUTHORIZED" });
    }
    if (!ctx.auth.orgId) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Se requiere un negocio activo",
      });
    }
    if (!hasCapability(ctx.auth.orgRole, capability)) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "No tenés permisos para realizar esta acción",
      });
    }
    return next({ ctx: { ...ctx, auth: ctx.auth } });
  });

/**
 * Gates a procedure by organization role. For SHOP accounts only (ADR 0003);
 * nothing uses it yet. Individual barbers get their own procedure in T11.
 */
export const orgProcedure = (capability: Capability) =>
  protectedProcedure.use(orgCapabilityMiddleware(capability));

/**
 * The product owner's back office (/admin). Anyone else gets NOT_FOUND, so
 * the route does not even admit it exists. The check is injectable for tests.
 */
export const createAdminProcedure = (
  isAdmin: (clerkUserId: string) => boolean,
) =>
  protectedProcedure.use(({ ctx, next }) => {
    if (!isAdmin(ctx.auth.userId)) throw new TRPCError({ code: "NOT_FOUND" });
    return next();
  });

export const adminProcedure = createAdminProcedure(isAdminUser);

/**
 * Resolves the caller's individual account and barber from the Clerk user id.
 * `null` = not onboarded yet.
 */
type ResolveProfessional = (
  clerkUserId: string,
  db: TRPCContext["db"],
) => Promise<{
  accountId: string;
  professionalId: string;
  access: AccountAccess & { plan: PaidPlan };
} | null>;

/**
 * Procedure for the signed-in individual barber: adds `ctx.accountId` and
 * `ctx.professionalId`, resolved server-side (never from input). The resolver
 * is injectable so the middleware is unit-testable.
 * An expired account is read-only (`assertAccess`): its mutations are refused
 * unless the procedure opts out with `allowExpired` (see `anyAccessProfessionalProcedure`).
 */
export const createProfessionalProcedure = (
  resolve: ResolveProfessional,
  { allowExpired = false }: { allowExpired?: boolean } = {},
) =>
  protectedProcedure.use(async ({ ctx, next, type }) => {
    const found = await resolve(ctx.auth.userId, ctx.db);
    if (!found) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Todavía no creaste tu cuenta",
      });
    }
    if (ctx.errorTags) ctx.errorTags.accountId = found.accountId;
    const now = new Date();
    if (!allowExpired) assertAccess(found.access, type, now);
    return next({
      ctx: {
        ...ctx,
        accountId: found.accountId,
        professionalId: found.professionalId,
        /** The plan whose limits apply now (`planOf`): trial Pro, lapsed Free. */
        plan: planOf(found.access, now),
      },
    });
  });

const resolveIndividual: ResolveProfessional = async (
  clerkUserId,
  database,
) => {
  const found =
    await createAccountRepository(database).findContextByClerkUserId(
      clerkUserId,
    );
  return found
    ? {
        accountId: found.account.id,
        professionalId: found.professional.id,
        access: found.account,
      }
    : null;
};

export const professionalProcedure =
  createProfessionalProcedure(resolveIndividual);

/**
 * `professionalProcedure` whose mutations still run on an expired account:
 * only for what a read-only panel must keep (cancelling a client's booking,
 * reading notices, turning a device off).
 */
export const anyAccessProfessionalProcedure = createProfessionalProcedure(
  resolveIndividual,
  { allowExpired: true },
);

/** `professionalProcedure` that the demo barber cannot call. */
export const nonDemoProfessionalProcedure = professionalProcedure.use(
  ({ ctx, next }) => {
    refuseDemo(ctx.auth.userId);
    return next();
  },
);
