/**
 * Adaptateur OpenAI Chat Completions (vision).
 *
 * Corps envoye :
 *   { model, messages: [{ role: "user", content: [ {type:"text"}, {type:"image_url"} ] }],
 *     max_tokens | max_completion_tokens }
 *
 * Compatibilite : le fait qu'une API se declare "OpenAI-compatible" ne garantit
 * PAS qu'elle accepte les images. Les erreurs du fournisseur sont donc traduites
 * en messages explicites, et test_vision_connection envoie une vraie image.
 */

import type { VisionConfig } from "../config/validate-config.js";
import { VisionError } from "../errors.js";
import { redactSecret, sanitizeProviderMessage } from "../util/redact.js";
import { composeInstruction, type VisionProvider, type VisionRequest, type VisionResponse } from "./provider.js";

interface ChatCompletionResponse {
  model?: unknown;
  choices?: Array<{ message?: { content?: unknown }; finish_reason?: unknown }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
  error?: { message?: unknown; type?: unknown; code?: unknown };
  [key: string]: unknown;
}

const VISION_MARKERS = [
  /image/i,
  /vision/i,
  /multimodal/i,
  /content/i,
  /media/i
];

function looksLikeVisionProblem(message: string): boolean {
  const lowered = message.toLowerCase();
  const mentionsSupport =
    lowered.includes("not support") ||
    lowered.includes("unsupported") ||
    lowered.includes("does not support") ||
    lowered.includes("invalid type") ||
    lowered.includes("unknown variant") ||
    lowered.includes("cannot process") ||
    lowered.includes("no endpoints found");
  return mentionsSupport && VISION_MARKERS.some((marker) => marker.test(lowered));
}

function extractErrorMessage(body: string, secret: string): string | null {
  if (!body.trim()) return null;
  try {
    const parsed = JSON.parse(body) as ChatCompletionResponse;
    const candidate = parsed.error?.message ?? parsed.message ?? parsed.error;
    if (typeof candidate === "string") return sanitizeProviderMessage(candidate, secret);
  } catch {
    // pas du JSON : on renvoie le debut du corps brut plus bas
  }
  return sanitizeProviderMessage(body, secret, 300);
}

function mapHttpError(status: number, detail: string | null, config: VisionConfig): VisionError {
  const suffix = detail ? ` Message du fournisseur : ${detail}` : "";
  switch (status) {
    case 400:
      return new VisionError(
        "MODEL_NO_VISION",
        `Le fournisseur a refuse la requete (HTTP 400).${suffix}`,
        "Verifiez que le modele accepte les images et que VISION_API_PATH pointe vers un endpoint de chat."
      );
    case 401:
      return new VisionError(
        "UNAUTHORIZED",
        `Cle API refusee (HTTP 401).${suffix}`,
        "Verifiez VISION_API_KEY avec `npx vision-bridge test`."
      );
    case 403:
      return new VisionError(
        "FORBIDDEN",
        `Acces refuse (HTTP 403).${suffix}`,
        "La cle existe mais n'a pas acces a ce modele, ou un filtrage regional bloque l'appel."
      );
    case 404:
      return new VisionError(
        "NOT_FOUND",
        `Endpoint introuvable (HTTP 404) sur ${config.endpointUrl}.${suffix}`,
        "Verifiez VISION_API_BASE_URL et VISION_API_PATH. Beaucoup d'API attendent .../v1 avec le chemin /chat/completions."
      );
    case 413:
      return new VisionError("IMAGE_TOO_LARGE", `Image refusee par le fournisseur (HTTP 413).${suffix}`, "Reduisez l'image ou VISION_MAX_IMAGE_MB.");
    case 415:
      return new VisionError(
        "MODEL_NO_VISION",
        `Format ou type d'entree refuse (HTTP 415).${suffix}`,
        "Le modele configure ne prend peut-etre pas en charge les images."
      );
    case 422:
      return new VisionError(
        "MODEL_NO_VISION",
        `Requete non traitee (HTTP 422).${suffix}`,
        "Le modele accepte peut-etre le texte mais pas les images."
      );
    case 429:
      return new VisionError(
        "RATE_LIMIT",
        `Limite de debit atteinte (HTTP 429).${suffix}`,
        "Attendez avant de relancer ; ne repetez pas la requete en boucle."
      );
    default:
      if (status >= 500) {
        return new VisionError("UPSTREAM_UNAVAILABLE", `Le fournisseur est indisponible (HTTP ${status}).${suffix}`);
      }
      return new VisionError("UPSTREAM_ERROR", `Le fournisseur a repondu HTTP ${status}.${suffix}`);
  }
}

function readTextContent(body: ChatCompletionResponse): string | null {
  const choice = body.choices?.[0];
  const content = choice?.message?.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    const parts = content
      .map((part) => {
        if (typeof part === "string") return part;
        if (part && typeof part === "object" && "text" in part && typeof (part as { text: unknown }).text === "string") {
          return (part as { text: string }).text;
        }
        return "";
      })
      .filter(Boolean);
    return parts.length > 0 ? parts.join("\n") : null;
  }
  return null;
}

export function createOpenAiCompatibleProvider(config: VisionConfig): VisionProvider {
  return {
    id: "openai-compatible",
    endpointUrl: config.endpointUrl,
    model: config.model,
    async analyze(request: VisionRequest): Promise<VisionResponse> {
      const content: Array<Record<string, unknown>> = [
        { type: "text", text: composeInstruction(request) },
        ...request.images.map((image) => ({
          type: "image_url",
          image_url: {
            url: `data:${image.mimeType};base64,${image.data.toString("base64")}`,
            detail: request.detail
          }
        }))
      ];

      const payload: Record<string, unknown> = {
        model: config.model,
        messages: [{ role: "user", content }],
        [config.maxTokensParam]: Math.min(Math.max(1, request.maxOutputTokens), config.maxOutputTokensCap)
      };

      const timeoutSignal = AbortSignal.timeout(config.timeoutMs);
      const signal = request.signal ? AbortSignal.any([request.signal, timeoutSignal]) : timeoutSignal;
      const startedAt = Date.now();

      let response: Response;
      try {
        response = await fetch(config.endpointUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: `Bearer ${config.apiKey}`
          },
          body: JSON.stringify(payload),
          signal
        });
      } catch (error) {
        const durationMs = Date.now() - startedAt;
        if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
          throw new VisionError(
            "TIMEOUT",
            `Le modele de vision n'a pas repondu en ${Math.round(durationMs / 1000)} s (limite ${config.timeoutMs} ms).`,
            "Augmentez VISION_TIMEOUT_MS si le modele est lent, ou posez une question plus courte."
          );
        }
        const reason = error instanceof Error ? redactSecret(error.message, config.apiKey) : "erreur reseau inconnue";
        throw new VisionError(
          "UPSTREAM_UNAVAILABLE",
          `Impossible de joindre l'API de vision (${oneLineHost(config.endpointUrl)}) : ${reason}.`,
          "Verifiez l'URL, la connexion reseau et un eventuel proxy."
        );
      }

      const durationMs = Date.now() - startedAt;
      const rawBody = await response.text().catch(() => "");

      if (!response.ok) {
        const detail = extractErrorMessage(rawBody, config.apiKey);
        if (response.status === 400 && detail && looksLikeVisionProblem(detail)) {
          throw new VisionError(
            "MODEL_NO_VISION",
            `Le modele "${config.model}" ne semble pas accepter les images.${detail ? ` Message : ${detail}` : ""}`,
            "Choisissez un modele multimodal, ou verifiez que l'endpoint est bien un endpoint de chat vision."
          );
        }
        throw mapHttpError(response.status, detail, config);
      }

      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("json")) {
        throw new VisionError(
          "ENDPOINT_INVALID",
          `L'endpoint a repondu ${contentType || "sans type de contenu"} au lieu de JSON.`,
          "VISION_API_BASE_URL ou VISION_API_PATH ne pointent probablement pas vers une API de chat."
        );
      }

      let body: ChatCompletionResponse;
      try {
        body = JSON.parse(rawBody) as ChatCompletionResponse;
      } catch {
        throw new VisionError("ENDPOINT_INVALID", "La reponse du fournisseur n'est pas du JSON valide.");
      }

      const text = readTextContent(body);
      if (!text || text.trim() === "") {
        const finish = typeof body.choices?.[0]?.finish_reason === "string" ? body.choices[0].finish_reason : "inconnu";
        throw new VisionError(
          "UPSTREAM_ERROR",
          `Le modele a renvoye une reponse vide (finish_reason : ${finish}).`,
          "Essayez une question plus simple, ou augmentez VISION_MAX_OUTPUT_TOKENS."
        );
      }

      const usage: { inputTokens?: number; outputTokens?: number } = {};
      if (typeof body.usage?.prompt_tokens === "number") usage.inputTokens = body.usage.prompt_tokens;
      if (typeof body.usage?.completion_tokens === "number") usage.outputTokens = body.usage.completion_tokens;

      return {
        text: text.trim(),
        model: typeof body.model === "string" ? body.model : config.model,
        usage,
        durationMs
      };
    }
  };
}

function oneLineHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return "endpoint configure";
  }
}
