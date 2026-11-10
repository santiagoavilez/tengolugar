import { env } from "~/env";

// Public-link host shown in previews; the app URL when configured.
export const linkHost = env.NEXT_PUBLIC_APP_URL
  ? new URL(env.NEXT_PUBLIC_APP_URL).host
  : "turnobarberia.com";
// Absolute links sent to clients (WhatsApp messages).
export const appOrigin = env.NEXT_PUBLIC_APP_URL
  ? new URL(env.NEXT_PUBLIC_APP_URL).origin
  : "https://turnobarberia.com";
export const cloudName = env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME;
