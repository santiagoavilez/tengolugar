/**
 * Delivery URL: square, face-centred crop, best quality for the browser. The
 * format is negotiated with the browser unless the consumer needs a fixed one.
 */
export const photoUrl = (args: {
  cloudName: string;
  publicId: string;
  size: number;
  /** For consumers that cannot decode WebP or AVIF (the `next/og` renderer). */
  format?: "jpg";
}) =>
  `https://res.cloudinary.com/${args.cloudName}/image/upload/c_fill,g_face,w_${args.size},h_${args.size},f_${args.format ?? "auto"},q_auto/${args.publicId}`;
