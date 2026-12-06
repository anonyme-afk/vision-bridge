/**
 * Erreurs typees du pont Vision.
 *
 * Chaque erreur porte un code stable, un message utilisateur en francais et une
 * piste de resolution. Aucune erreur ne doit contenir de cle API : la
 * sanitisation est faite a la source (voir util/redact.ts).
 */

export type VisionErrorCode =
  | "CONFIG_MISSING"
  | "CONFIG_INVALID"
  | "INPUT_INVALID"
  | "IMAGE_SOURCE_INVALID"
  | "IMAGE_UNREACHABLE"
  | "IMAGE_FORMAT_UNSUPPORTED"
  | "IMAGE_TOO_LARGE"
  | "IMAGE_PATH_NOT_ALLOWED"
  | "IMAGE_REF_UNKNOWN"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "ENDPOINT_INVALID"
  | "MODEL_NO_VISION"
  | "RATE_LIMIT"
  | "TIMEOUT"
  | "UPSTREAM_UNAVAILABLE"
  | "UPSTREAM_ERROR"
  | "INTERNAL";

export class VisionError extends Error {
  readonly code: VisionErrorCode;
  readonly hint?: string;

  constructor(code: VisionErrorCode, message: string, hint?: string) {
    super(message);
    this.name = "VisionError";
    this.code = code;
    this.hint = hint;
  }
}

/** Rend une erreur lisible par le modele appelant, sans secret et avec une piste. */
export function formatToolError(error: unknown): string {
  if (error instanceof VisionError) {
    const lines = [`Erreur ${error.code} : ${error.message}`];
    if (error.hint) lines.push(`Piste : ${error.hint}`);
    return lines.join("\n");
  }
  if (error instanceof Error) {
    return [
      `Erreur interne : ${error.message}`,
      "Piste : lancez l'outil get_vision_status pour verifier la configuration."
    ].join("\n");
  }
  return "Erreur interne inconnue. Lancez get_vision_status pour verifier la configuration.";
}

export function isVisionError(error: unknown): error is VisionError {
  return error instanceof VisionError;
}
