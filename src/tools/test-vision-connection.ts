/**
 * test_vision_connection : preuve que le modele configure traite VRAIMENT les images.
 * Une requete texte ou un simple test HTTP ne suffirait pas.
 */

import type { VisionConfig } from "../config/validate-config.js";
import { formatDuration, oneLine } from "../util/text.js";
import {
  EXPECTED_COLOR_KEYWORDS,
  TEST_IMAGE_BYTES,
  TEST_IMAGE_MIME,
  TEST_QUESTION
} from "../images/test-image.js";
import type { VisionProvider } from "../providers/provider.js";
import { redactSecret, sanitizeUrlForDisplay } from "../util/redact.js";

export interface ConnectionTestReport {
  ok: boolean;
  model: string;
  apiFormat: string;
  endpoint: string;
  durationMs: number;
  answer: string | null;
  visionConfirmed: boolean;
  error: string | null;
}

export async function runConnectionTest(
  config: VisionConfig,
  provider: VisionProvider
): Promise<ConnectionTestReport> {
  const base: Omit<ConnectionTestReport, "ok" | "answer" | "visionConfirmed" | "error" | "durationMs"> = {
    model: config.model,
    apiFormat: config.apiFormat,
    endpoint: sanitizeUrlForDisplay(config.endpointUrl)
  };

  try {
    const result = await provider.analyze({
      question: TEST_QUESTION,
      images: [{ mimeType: "image/png", data: TEST_IMAGE_BYTES }],
      detail: "low",
      maxOutputTokens: 32
    });
    const answer = oneLine(result.text, 200);
    const lower = answer.toLowerCase();
    const visionConfirmed = EXPECTED_COLOR_KEYWORDS.some((keyword) => lower.includes(keyword));
    return {
      ...base,
      ok: true,
      durationMs: result.durationMs,
      answer,
      visionConfirmed,
      error: null
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ...base,
      ok: false,
      durationMs: 0,
      answer: null,
      visionConfirmed: false,
      error: redactSecret(message, config.apiKey)
    };
  }
}

/** Mise en forme humaine du rapport, sans secret. */
export function formatConnectionReport(report: ConnectionTestReport): string {
  const lines = [
    report.ok ? "Etat : SUCCES" : "Etat : ECHEC",
    `Format d'API : ${report.apiFormat}`,
    `Modele : ${report.model}`,
    `Endpoint : ${report.endpoint}`,
    report.ok ? `Duree : ${formatDuration(report.durationMs)}` : "Duree : n/a"
  ];
  if (report.answer) lines.push(`Reponse du modele : ${report.answer}`);
  if (report.ok && !report.visionConfirmed) {
    lines.push(
      "Avertissement : le modele a repondu, mais pas avec la couleur attendue (rouge). " +
        "Il traite peut-etre l'image sans vraiment la voir : verifiez le modele choisi."
    );
  }
  if (report.error) lines.push(`Erreur : ${report.error}`);
  return lines.join("\n");
}

export const TEST_IMAGE_MIME_TYPE = TEST_IMAGE_MIME;
