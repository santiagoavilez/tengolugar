import type { TRPCRouterRecord } from "@trpc/server";

import {
  CheckSlugSchema,
  EditProfileSchema,
  OnboardSchema,
  SignupRequestPhoneCodeSchema,
  SignupVerifyPhoneCodeSchema,
  UpdateAccountSettingsSchema,
  UpdateDepositSchema,
  UpdatePhotoSchema,
  UpdateProfileSchema,
} from "@acme/db";
import { db } from "@acme/db/client";

import { cloudinaryPhotos } from "../../lib/cloudinary-photos";
import { isDemoUser } from "../../lib/demo";
import { whatsAppCodeSender } from "../../lib/whatsapp-code-sender";
import {
  nonDemoProfessionalProcedure,
  nonDemoProtectedProcedure,
  protectedProcedure,
} from "../../trpc";
import { createPhoneVerificationService } from "../phone-verification/phone-verification.service";
import { photoDeletions } from "../photo-deletion/photo-deletion.router";
import { userRateLimitedProcedure } from "../rate-limit/rate-limit.procedure";
import { RATE_LIMITS } from "../rate-limit/rate-limit.service";
import { createSignupPhoneRepository } from "../signup-phone/signup-phone.repository";
import { createWhatsAppMessageRepository } from "../whatsapp-message/whatsapp-message.repository";
import { createAccountRepository } from "./account.repository";
import { createAccountService } from "./account.service";

const repository = createAccountRepository(db);
const service = createAccountService({
  repository,
  photos: cloudinaryPhotos,
  deletions: photoDeletions,
  isDemoUser,
  requirePhoneCode: process.env.WHATSAPP_BOOKING_CODE === "true",
  phoneVerification: createPhoneVerificationService({
    repository: createSignupPhoneRepository(db),
    sender: whatsAppCodeSender(createWhatsAppMessageRepository(db).record),
    scope: "signup",
    findAccountId: async (clerkUserId) =>
      (await repository.findContextByClerkUserId(clerkUserId))?.account.id ??
      null,
  }),
});

// No return annotation: it would erase the procedure types the web client infers.
export const createAccountRouter = () =>
  ({
    phoneCodeRequired: protectedProcedure.query(({ ctx }) =>
      service.phoneCodeRequired(ctx.auth.userId),
    ),
    requestPhoneCode: userRateLimitedProcedure(RATE_LIMITS.signupCodeRequest)
      .input(SignupRequestPhoneCodeSchema)
      .mutation(({ ctx, input }) =>
        service.requestPhoneCode(ctx.auth.userId, input.whatsapp),
      ),
    verifyPhoneCode: userRateLimitedProcedure(RATE_LIMITS.signupCodeVerify)
      .input(SignupVerifyPhoneCodeSchema)
      .mutation(({ ctx, input }) =>
        service.verifyPhoneCode(ctx.auth.userId, input.whatsapp, input.code),
      ),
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
    // Ajustes → Seña: opt-in deposits, their terms and the hold, saved together.
    updateDeposit: nonDemoProfessionalProcedure
      .input(UpdateDepositSchema)
      .mutation(({ ctx, input }) =>
        service.updateDeposit(
          ctx.accountId,
          ctx.professionalId,
          input,
          ctx.plan,
        ),
      ),
    updateSettings: nonDemoProfessionalProcedure
      .input(UpdateAccountSettingsSchema)
      .mutation(({ ctx, input }) =>
        service.updateSettings(ctx.accountId, input),
      ),
    editProfile: nonDemoProfessionalProcedure
      .input(EditProfileSchema)
      .mutation(({ ctx, input }) =>
        service.editProfile(
          ctx.accountId,
          ctx.professionalId,
          input,
          ctx.auth.userId,
        ),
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
