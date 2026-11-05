/** Delivery URL: square, face-centred crop, best format and quality for the browser. */
export const photoUrl = (args: {
  cloudName: string;
  publicId: string;
  size: number;
}) =>
  `https://res.cloudinary.com/${args.cloudName}/image/upload/c_fill,g_face,w_${args.size},h_${args.size},f_auto,q_auto/${args.publicId}`;
