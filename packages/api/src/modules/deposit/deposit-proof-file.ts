import { Buffer } from "node:buffer";
import { TRPCError } from "@trpc/server";

const MAX_BYTES = 4 * 1024 * 1024;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);
const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "mif1", "msf1"]);
export const DEPOSIT_PROOF_PDF_SUFFIX = "-pdf";

const invalidFile = (message: string) =>
  new TRPCError({ code: "BAD_REQUEST", message });

export async function readDepositProofFile(
  file: Pick<Blob, "size" | "arrayBuffer">,
) {
  if (file.size > MAX_BYTES)
    throw invalidFile("El comprobante no puede superar los 4 MB.");

  const bytes = await file.arrayBuffer();
  const header = Buffer.from(bytes);
  if (header.subarray(0, 3).equals(JPEG)) return { bytes, mime: "image/jpeg" };
  if (header.subarray(0, 8).equals(PNG)) return { bytes, mime: "image/png" };
  if (header.toString("latin1", 0, 5) === "%PDF-")
    return { bytes, mime: "application/pdf" };
  if (
    header.toString("latin1", 0, 4) === "RIFF" &&
    header.toString("latin1", 8, 12) === "WEBP"
  )
    return { bytes, mime: "image/webp" };
  if (
    header.toString("latin1", 4, 8) === "ftyp" &&
    HEIC_BRANDS.has(header.toString("latin1", 8, 12))
  )
    throw invalidFile(
      "El formato HEIC no es compatible. Elegí un archivo JPG, PNG, WebP o PDF.",
    );
  throw invalidFile("Elegí un archivo JPG, PNG, WebP o PDF.");
}
