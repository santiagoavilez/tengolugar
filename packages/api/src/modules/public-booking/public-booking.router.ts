import type { TRPCRouterRecord } from "@trpc/server";

import {
  PublicBookingTokenSchema,
  PublicCreateBookingSchema,
  PublicProfileSchema,
  PublicSlotsSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import { isDemoUser } from "../../lib/demo";
import { publicProcedure } from "../../trpc";
import { recordNotice } from "../notification/notification.router";
import { notifyBarber } from "../push/push.router";
import { waitlistHooks } from "../waitlist/waitlist.router";
import { createPublicBookingRepository } from "./public-booking.repository";
import { createPublicBookingService } from "./public-booking.service";

const publicBooking = createPublicBookingService({
  repository: createPublicBookingRepository(db),
  notifyBarber,
  isDemoUser,
  recordNotice,
  waitlist: waitlistHooks,
});

// No session here: the slug and the booking token are the only inputs that
// select data, and the service resolves every owner id from them.
export const createPublicBookingRouter = () =>
  ({
    profile: publicProcedure
      .input(PublicProfileSchema)
      .query(({ input }) => publicBooking.profile(input.slug)),
    slots: publicProcedure
      .input(PublicSlotsSchema)
      .query(({ input }) =>
        publicBooking.slots(input.slug, input.serviceId, input.date),
      ),
    create: publicProcedure
      .input(PublicCreateBookingSchema)
      .mutation(({ input }) => publicBooking.create(input)),
    get: publicProcedure
      .input(PublicBookingTokenSchema)
      .query(({ input }) => publicBooking.get(input.token)),
    cancel: publicProcedure
      .input(PublicBookingTokenSchema)
      .mutation(({ input }) => publicBooking.cancel(input.token)),
  }) satisfies TRPCRouterRecord;
