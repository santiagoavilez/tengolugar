import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";

import {
  CheckSlugSchema,
  EditProfileSchema,
  OnboardSchema,
  UpdateAccountSettingsSchema,
  UpdatePhotoSchema,
  UpdateProfileSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import { isDemoUser } from "../../lib/demo";
import { createPhotoUploads } from "../../lib/photo-upload";
import {
  nonDemoProfessionalProcedure,
  nonDemoProtectedProcedure,
  protectedProcedure,
} from "../../trpc";
import { createAccountRepository } from "./account.repository";
import { createAccountService } from "./account.service";

// Env is read here, not in the Next app: this package has no access to `~/env`.
const photos = createPhotoUploads({
  folder: process.env.CLOUDINARY_FOLDER,
  credentials: () => {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !apiSecret)
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "La subida de fotos no está configurada",
      });
    return { cloudName, apiKey, apiSecret };
  },
});
const service = createAccountService({
  repository: createAccountRepository(db),
  photos,
  isDemoUser,
});

// No return annotation: it would erase the procedure types the web client infers.
export const createAccountRouter = () =>
  ({
    me: protectedProcedure.query(({ ctx }) => service.me(ctx.auth.userId)),
    onboard: protectedProcedure
      .input(OnboardSchema)
      .mutation(({ ctx, input }) => service.onboard(ctx.auth.userId, input)),
    checkSlug: protectedProcedure
      .input(CheckSlugSchema)
      .query(({ input }) => service.checkSlug(input.slug)),
    // A mutation (not a query): every call mints a fresh public id and signature.
    signPhotoUpload: nonDemoProtectedProcedure.mutation(({ ctx }) =>
      service.signPhotoUpload(ctx.auth.userId),
    ),
    // The slug is not editable: changing it would break shared links.
    updateProfile: nonDemoProfessionalProcedure
      .input(UpdateProfileSchema)
      .mutation(({ ctx, input }) =>
        service.updateProfile(ctx.accountId, ctx.professionalId, input),
      ),
    updateSettings: nonDemoProfessionalProcedure
      .input(UpdateAccountSettingsSchema)
      .mutation(({ ctx, input }) =>
        service.updateSettings(ctx.accountId, input),
      ),
    editProfile: nonDemoProfessionalProcedure
      .input(EditProfileSchema)
      .mutation(({ ctx, input }) =>
        service.editProfile(ctx.accountId, ctx.professionalId, input),
      ),
    updatePhoto: nonDemoProfessionalProcedure
      .input(UpdatePhotoSchema)
      .mutation(({ ctx, input }) =>
        service.updatePhoto(
          ctx.auth.userId,
          ctx.accountId,
          ctx.professionalId,
          input.photoPublicId,
        ),
      ),
  }) satisfies TRPCRouterRecord;
