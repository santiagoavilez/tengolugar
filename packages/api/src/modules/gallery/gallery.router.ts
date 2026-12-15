import type { TRPCRouterRecord } from "@trpc/server";

import { AddGalleryPhotoSchema, RemoveGalleryPhotoSchema } from "@acme/db";
import { db } from "@acme/db/client";

import { cloudinaryPhotos } from "../../lib/cloudinary-photos";
import {
  nonDemoProfessionalProcedure,
  professionalProcedure,
} from "../../trpc";
import { photoDeletions } from "../photo-deletion/photo-deletion.router";
import { createGalleryRepository } from "./gallery.repository";
import { createGalleryService } from "./gallery.service";

const service = createGalleryService({
  repository: createGalleryRepository(db),
  photos: cloudinaryPhotos,
  deletions: photoDeletions,
});

// No return annotation: it would erase the procedure types the web client infers.
export const createGalleryRouter = () =>
  ({
    list: professionalProcedure.query(({ ctx }) =>
      service.list(ctx.accountId, ctx.professionalId),
    ),
    // A mutation (not a query): every call mints a fresh public id and signature.
    signUpload: nonDemoProfessionalProcedure.mutation(({ ctx }) =>
      service.signUpload(ctx.auth.userId),
    ),
    add: nonDemoProfessionalProcedure
      .input(AddGalleryPhotoSchema)
      .mutation(({ ctx, input }) =>
        service.add(
          ctx.auth.userId,
          ctx.accountId,
          ctx.professionalId,
          input.publicId,
          ctx.plan,
        ),
      ),
    remove: nonDemoProfessionalProcedure
      .input(RemoveGalleryPhotoSchema)
      .mutation(({ ctx, input }) =>
        service.remove(
          ctx.auth.userId,
          ctx.accountId,
          ctx.professionalId,
          input.id,
        ),
      ),
  }) satisfies TRPCRouterRecord;
