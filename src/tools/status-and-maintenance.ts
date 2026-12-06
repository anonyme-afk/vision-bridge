/**
 * test_vision_connection (outil MCP) et get_vision_status / forget_image.
 * Regroupes ici car ils sont courts et sans logique metier lourde.
 */

import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { describeConfigSafely } from "../config/validate-config.js";
import { VisionError } from "../errors.js";
import { formatBytes } from "../util/text.js";
import type { VisionRuntime } from "./runtime.js";
import { runTool, textResult } from "./shared.js";
import { formatConnectionReport, runConnectionTest } from "./test-vision-connection.js";

export function registerTestVisionConnection(server: McpServer, runtime: VisionRuntime): void {
  server.registerTool(
    "test_vision_connection",
    {
      title: "Tester la connexion vision",
      description: `Verifie que la configuration fonctionne VRAIMENT : envoie une petite image de test (un carre rouge integre au projet) et une question simple au modele de vision.

Contrairement a un simple test HTTP, cet appel prouve que le modele accepte les images. A utiliser apres un changement de cle, d'URL ou de modele, ou en cas d'erreur inexplicable.

N'affiche jamais la cle API.`,
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true }
    },
    async () =>
      runTool(async () => {
        const config = runtime.config;
        const report = await runConnectionTest(config, runtime.provider);
        const body = `${formatConnectionReport(report)}\n\nImage envoyee : carre rouge 16x16 PNG (integre au projet).`;
        return report.ok ? textResult(body) : { isError: true, content: [{ type: "text", text: body }] };
      })
  );
}

export function registerGetVisionStatus(server: McpServer, runtime: VisionRuntime): void {
  server.registerTool(
    "get_vision_status",
    {
      title: "Etat de Vision Bridge",
      description: `Affiche l'etat de la configuration sans reveler de secret : format d'API, modele, endpoint, limites (taille d'image, timeout, cache) et problemes eventuels.

A utiliser quand un autre outil echoue, ou pour verifier que la configuration est complete. Ne retourne jamais la cle API, meme partiellement.`,
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
    },
    async () =>
      runTool(async () => {
        const inspection = runtime.refresh();
        const summary = describeConfigSafely(inspection);
        const cache = runtime.cache.stats();
        const lines = [
          `Etat : ${inspection.ok ? "configure et valide" : "NON configure"}`,
          `Format d'API : ${String(summary.apiFormat)}`,
          `Modele : ${summary.model ?? "(non defini)"}`,
          `Endpoint : ${summary.endpointUrl ?? "(non defini)"}`,
          `Cle API : ${summary.apiKeyConfigured ? "presente (valeur masquee)" : "absente"}`,
          `Fichier de configuration : ${inspection.raw.file.path} (${inspection.raw.file.exists ? "existe" : "absent"})`,
          `Timeout : ${(summary.timeoutMs as number) / 1000} s`,
          `Taille maximale d'image : ${formatBytes(summary.maxImageBytes as number)}`,
          `Repertoires locaux autorises : ${
            (summary.allowedLocalDirs as string[]).length > 0
              ? (summary.allowedLocalDirs as string[]).join(", ")
              : "aucun (URL et Base64 uniquement)"
          }`,
          `Cache : ${cache.items} image(s), ${formatBytes(cache.bytes)} / ${formatBytes(cache.maxBytes)}, expiration ${
            cache.ttlMs / 60_000
          } min`,
          `URL privees autorisees (deconseille) : ${summary.privateUrlsAllowed ? "oui" : "non"}`
        ];
        if (inspection.problems.length > 0) {
          lines.push("", "Problemes :", ...inspection.problems.map((problem) => `- ${problem}`));
        }
        if (inspection.warnings.length > 0) {
          lines.push("", "Avertissements :", ...inspection.warnings.map((warning) => `- ${warning}`));
        }
        return textResult(lines.join("\n"));
      })
  );
}

export function registerForgetImage(server: McpServer, runtime: VisionRuntime): void {
  server.registerTool(
    "forget_image",
    {
      title: "Oublier une image",
      description: `Supprime immediatement du cache memoire l'image associee a une image_ref.

A utiliser quand l'utilisateur a termine ses questions sur une image, ou pour des raisons de confidentialite. Les references expirent aussi automatiquement apres la duree configuree.

Ne supprime rien d'autre : aucun fichier ni image distante n'est modifie.`,
      inputSchema: z.strictObject({
        image_ref: z.string().min(1).describe("La reference renvoyee par un appel precedent.")
      }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }
    },
    async ({ image_ref }) =>
      runTool(async () => {
        const ref = image_ref.trim();
        if (!ref.startsWith("vbi_")) {
          throw new VisionError(
            "INPUT_INVALID",
            "Ce n'est pas une image_ref valide (elle commence par 'vbi_').",
            "Utilisez la reference exacte renvoyee par analyze_image, describe_image ou compare_images."
          );
        }
        const removed = runtime.cache.delete(ref);
        return textResult(
          removed
            ? `Reference ${ref} supprimee. L'image n'est plus en memoire.`
            : "Cette reference est deja absente (expiree ou deja supprimee). Aucune action necessaire."
        );
      })
  );
}
