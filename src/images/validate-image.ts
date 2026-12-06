/**
 * Detection du type reel d'une image a partir de ses octets.
 * L'extension du fichier n'est jamais utilisee comme preuve.
 */

import { SUPPORTED_MIME_TYPES, type SupportedMimeType } from "../constants.js";

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const WEBP_RIFF = Buffer.from("RIFF", "ascii");
const WEBP_TAG = Buffer.from("WEBP", "ascii");
const GIF_SIGNATURE = Buffer.from("GIF8", "ascii");
const HEIC_BRANDS = ["heic", "heix", "hevc", "heim", "heis", "mif1", "msf1"];

export function sniffImageMime(data: Buffer): SupportedMimeType | null {
  if (data.length >= PNG_SIGNATURE.length && data.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    return "image/png";
  }
  if (data.length >= JPEG_SIGNATURE.length && data.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE)) {
    return "image/jpeg";
  }
  if (
    data.length >= 12 &&
    data.subarray(0, 4).equals(WEBP_RIFF) &&
    data.subarray(8, 12).equals(WEBP_TAG)
  ) {
    return "image/webp";
  }
  return null;
}

/** Explique un refus de format de la facon la plus utile possible. */
export function explainUnsupportedFormat(data: Buffer): string {
  if (data.length >= 4 && data.subarray(0, 4).equals(GIF_SIGNATURE)) {
    return "Le format GIF n'est pas pris en charge (risque d'animation non representable). Convertissez l'image en PNG ou JPEG.";
  }
  if (data.length >= 12 && data.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = data.subarray(8, 12).toString("ascii").toLowerCase();
    if (HEIC_BRANDS.includes(brand)) {
      return "Le format HEIC/HEIF n'est pas pris en charge. Convertissez l'image en JPEG ou PNG d'abord.";
    }
  }
  if (data.subarray(0, 5).toString("ascii") === "<?xml" || data.subarray(0, 4).toString("ascii") === "<svg") {
    return "Le format SVG n'est pas pris en charge (texte vectoriel, pas une image bitmap). Convertissez-le en PNG.";
  }
  if (data.subarray(0, 4).toString("ascii") === "%PDF") {
    return "Le fichier recu est un PDF, pas une image. Fournissez une image PNG, JPEG ou WebP.";
  }
  return `Format d'image non reconnu. Formats acceptes : ${SUPPORTED_MIME_TYPES.join(", ")}.`;
}

export function isSupportedMimeType(value: string): value is SupportedMimeType {
  return (SUPPORTED_MIME_TYPES as readonly string[]).includes(value);
}

export interface ImageMimeGuardFailure {
  error: string;
  detected: string;
}

/** Verifie la coherence entre le type declare et le contenu reel. */
export function checkMimeConsistency(
  data: Buffer,
  declared: SupportedMimeType | undefined
): ImageMimeGuardFailure | null {
  const detected = sniffImageMime(data);
  if (!detected) {
    return { error: explainUnsupportedFormat(data), detected: "inconnu" };
  }
  if (declared && declared !== detected) {
    return {
      error: `Le contenu de l'image est du ${detected} mais le type declare est ${declared}. Corrigez mime_type.`,
      detected
    };
  }
  return null;
}
