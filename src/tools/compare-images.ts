/**
 * compare_images : 2 a 4 images, une question de comparaison.
 * Les differences ne doivent pas etre affirmees si elles ne sont pas visibles.
 */

import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { DEFAULTS } from "../constants.js";
import { VisionError } from "../errors.js";
import { cacheResolvedImage, resolveImageSource } from "../images/resolve-image.js";
import { formatDuration } from "../util/text.js";
import type { VisionRuntime } from "./runtime.js";
import { clamp, requestSignal, runTool, textResult } from "./shared.js";

export function registerCompareImages(server: McpServer, runtime: VisionRuntime): void {
  server.registerTool(
    "compare_images",
    {
      title: "Comparer des images",
      description: `Compare de 2 a 4 images et repond a une question sur leurs differences ou similitudes.

Cas d'usage : deux versions d'une interface, avant/apres, deux photos du meme objet.

Chaque image fournit exactement une source : image_url, image_path, image_base64 + mime_type, ou image_ref.
Ne presente pas une difference comme certaine si elle n'est pas clairement visible : le modele de vision doit signaler l'incertitude.`,
      inputSchema: z.strictObject({
        images: z
          .array(
            z.strictObject({
              image_url: z.string().min(1).optional().describe("URL http(s) publique."),
              image_path: z.string().min(1).optional().describe("Chemin absolu local autorise."),
              image_base64: z.string().min(1).optional().describe("Contenu Base64 (exige mime_type)."),
              mime_type: z.enum(["image/png", "image/jpeg", "image/webp"]).optional().describe("Type MIME reel."),
              image_ref: z.string().min(1).optional().describe("Reference renvoyee par un appel precedent.")
            })
          )
          .min(2)
          .max(4)
          .describe("De 2 a 4 images, dans l'ordre de comparaison."),
        question: z
          .string()
          .min(1)
          .max(DEFAULTS.maxQuestionLength)
          .describe("Question de comparaison, par exemple 'Quelles differences vois-tu entre l'image 1 et l'image 2 ?'"),
        detail: z.enum(["low", "auto", "high"]).optional().describe("Niveau de detail (low, auto, high)."),
        language: z.string().min(2).max(40).optional().describe("Langue de reponse attendue."),
        max_output_tokens: z.number().int().min(1).max(32_000).optional().describe("Limite de sortie souhaitee.")
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
    },
    async (args, ctx) =>
      runTool(async () => {
        const config = runtime.config;
        if (args.images.length > config.maxImages) {
          throw new VisionError(
            "INPUT_INVALID",
            `Trop d'images : ${args.images.length} fournies, ${config.maxImages} autorisees (VISION_MAX_IMAGES).`
          );
        }

        const resolved = [];
        const refs: string[] = [];
        for (const entry of args.images) {
          const image = await resolveImageSource(entry, {
            cache: runtime.cache,
            allowedLocalDirs: config.allowedLocalDirs,
            maxImageBytes: config.maxImageBytes,
            timeoutMs: config.timeoutMs,
            allowPrivateUrls: config.allowPrivateUrls
          });
          const { imageRef } = cacheResolvedImage(image, entry.image_ref, runtime.cache);
          if (imageRef) refs.push(imageRef);
          resolved.push(image);
        }

        const maxOutputTokens = clamp(
          args.max_output_tokens ?? config.maxOutputTokens,
          1,
          config.maxOutputTokensCap
        );
        const signal = requestSignal(ctx);
        const result = await runtime.provider.analyze({
          question: args.question.trim(),
          images: resolved.map((image) => ({ mimeType: image.mimeType, data: image.data })),
          detail: args.detail ?? config.defaultDetail,
          maxOutputTokens,
          ...(args.language ? { language: args.language } : {}),
          ...(signal ? { signal } : {})
        });

        const header = [
          `images comparees : ${resolved.length}`,
          `image_ref : ${refs.join(", ") || "(indisponible)"}`,
          `modele : ${result.model} | duree : ${formatDuration(result.durationMs)}`
        ].join("\n");

        return textResult(`${header}\n\n--- Comparaison du modele de vision ---\n${result.text}`);
      })
  );
}
