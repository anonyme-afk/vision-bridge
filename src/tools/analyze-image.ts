/**
 * analyze_image : outil principal.
 *
 * Envoie une image (URL, chemin local, Base64 ou image_ref) et une question
 * libre au modele de vision configure, puis renvoie l'analyse texte.
 * Toute nouvelle image est mise en cache et une reference opaque est renvoyee
 * pour les questions de suivi.
 */

import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { DEFAULTS } from "../constants.js";
import { VisionError } from "../errors.js";
import { cacheResolvedImage, resolveImageSource, type ImageSourceInput } from "../images/resolve-image.js";
import { formatDuration } from "../util/text.js";
import type { VisionRuntime } from "./runtime.js";
import { clamp, requestSignal, runTool, textResult } from "./shared.js";

export const imageSourceShape = {
  image_url: z.string().min(1).optional().describe("URL http(s) publique directement accessible par le serveur."),
  image_path: z
    .string()
    .min(1)
    .optional()
    .describe("Chemin ABSOLU d'un fichier local, dans un dossier autorise par VISION_ALLOWED_LOCAL_DIRS."),
  image_base64: z
    .string()
    .min(1)
    .optional()
    .describe("Contenu de l'image encode en Base64 (data URL acceptee). Exige mime_type."),
  mime_type: z
    .enum(["image/png", "image/jpeg", "image/webp"])
    .optional()
    .describe("Type MIME reel de l'image. Obligatoire avec image_base64."),
  image_ref: z
    .string()
    .min(1)
    .optional()
    .describe("Reference temporaire renvoyee par un appel precedent, pour poser une autre question sur la meme image.")
};

export const detailSchema = z
  .enum(["low", "auto", "high"])
  .optional()
  .describe("Niveau de detail demande au fournisseur : low (rapide), auto (defaut), high (fin).");

export function registerAnalyzeImage(server: McpServer, runtime: VisionRuntime): void {
  server.registerTool(
    "analyze_image",
    {
      title: "Analyser une image",
      description: `Pose une question precise a un modele de vision sur UNE image. C'est l'outil principal de Vision Bridge.

Utilisez-le pour lire du texte, identifier un element, expliquer une capture d'ecran, interpreter un graphique ou un schema.

Sources acceptees, exactement une par appel :
  - image_url : URL http(s) publique
  - image_path : chemin absolu local autorise
  - image_base64 + mime_type : contenu encode
  - image_ref : reference renvoyee par un appel precedent

La reponse contient une ligne "image_ref : <id>" : conservez-la et reutilisez-la pour les questions suivantes sur la meme image, sans retransmettre l'image.

Exemple : image_path="C:\\Images\\erreur.png", question="Quel est le message d'erreur affiche et que signifie-t-il ?"`,
      inputSchema: z.strictObject({
        ...imageSourceShape,
        question: z
          .string()
          .min(1)
          .max(DEFAULTS.maxQuestionLength)
          .describe("Question en langage naturel, precise et ciblee."),
        detail: detailSchema,
        language: z
          .string()
          .min(2)
          .max(40)
          .optional()
          .describe("Langue de reponse attendue, par exemple 'francais' ou 'English'."),
        max_output_tokens: z
          .number()
          .int()
          .min(1)
          .max(32_000)
          .optional()
          .describe("Limite de sortie souhaitee. Plafonnee par VISION_MAX_OUTPUT_TOKENS_CAP.")
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
    },
    async (args, ctx) =>
      runTool(async () => {
        const config = runtime.config;
        const question = args.question.trim();
        if (!question) {
          throw new VisionError("INPUT_INVALID", "question est vide.", "Posez une question precise sur l'image.");
        }
        const source: ImageSourceInput = {
          ...(args.image_url ? { image_url: args.image_url } : {}),
          ...(args.image_path ? { image_path: args.image_path } : {}),
          ...(args.image_base64 ? { image_base64: args.image_base64 } : {}),
          ...(args.mime_type ? { mime_type: args.mime_type } : {}),
          ...(args.image_ref ? { image_ref: args.image_ref } : {})
        };

        const image = await resolveImageSource(source, {
          cache: runtime.cache,
          allowedLocalDirs: config.allowedLocalDirs,
          maxImageBytes: config.maxImageBytes,
          timeoutMs: config.timeoutMs,
          allowPrivateUrls: config.allowPrivateUrls
        });
        const { imageRef } = cacheResolvedImage(image, args.image_ref, runtime.cache);

        const maxOutputTokens = clamp(
          args.max_output_tokens ?? config.maxOutputTokens,
          1,
          config.maxOutputTokensCap
        );
        const signal = requestSignal(ctx);
        const result = await runtime.provider.analyze({
          question,
          images: [{ mimeType: image.mimeType, data: image.data }],
          detail: args.detail ?? config.defaultDetail,
          maxOutputTokens,
          ...(args.language ? { language: args.language } : {}),
          ...(signal ? { signal } : {})
        });

        const header = [
          `image_ref : ${imageRef ?? "(indisponible)"}`,
          `modele : ${result.model} | duree : ${formatDuration(result.durationMs)} | image : ${image.label}`
        ].join("\n");

        return textResult(`${header}\n\n--- Analyse du modele de vision ---\n${result.text}`);
      })
  );
}
