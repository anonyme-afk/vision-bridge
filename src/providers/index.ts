/**
 * Registre des fournisseurs.
 *
 * Point d'extension unique : ajouter un adaptateur ici le rend disponible via
 * VISION_API_FORMAT sans toucher aux outils MCP.
 */

import type { ApiFormat, VisionConfig } from "../config/validate-config.js";
import { VisionError } from "../errors.js";
import { createOpenAiCompatibleProvider } from "./openai-compatible.js";
import type { VisionProvider } from "./provider.js";

export const SUPPORTED_FORMATS: readonly ApiFormat[] = ["openai-compatible"];

export function createProvider(config: VisionConfig): VisionProvider {
  switch (config.apiFormat) {
    case "openai-compatible":
      return createOpenAiCompatibleProvider(config);
    default: {
      const unsupported: never = config.apiFormat;
      throw new VisionError(
        "CONFIG_INVALID",
        `Format d'API non pris en charge : ${String(unsupported)}.`,
        `Formats implementes : ${SUPPORTED_FORMATS.join(", ")}.`
      );
    }
  }
}

export type { VisionProvider } from "./provider.js";
