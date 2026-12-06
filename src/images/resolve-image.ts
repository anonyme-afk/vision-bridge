/**
 * Resolution d'une source d'image vers des octets verifies.
 *
 * Une et une seule source par image : image_url, image_path,
 * image_base64+mime_type, ou image_ref.
 */

import type { SupportedMimeType } from "../constants.js";
import { VisionError } from "../errors.js";
import { oneLine } from "../util/text.js";
import type { ImageCache } from "./image-cache.js";
import { readLocalImage } from "./local-file.js";
import { assertUrlIsSafe, fetchImageFromUrl, type DnsLookup } from "./url-guard.js";
import { checkMimeConsistency, isSupportedMimeType, sniffImageMime } from "./validate-image.js";

export interface ImageSourceInput {
  image_url?: string;
  image_path?: string;
  image_base64?: string;
  mime_type?: string;
  image_ref?: string;
}

export interface ResolvedImage {
  data: Buffer;
  mimeType: SupportedMimeType;
  /** true si l'image provient du cache (pas de nouvelle entree a creer). */
  fromCache: boolean;
  /** Description courte, sans chemin complet ni URL complete. */
  label: string;
}

export interface ResolveContext {
  cache: ImageCache;
  allowedLocalDirs: string[];
  maxImageBytes: number;
  timeoutMs: number;
  allowPrivateUrls: boolean;
  lookup?: DnsLookup;
  fetchImpl?: typeof fetch;
}

const SOURCE_KEYS = ["image_url", "image_path", "image_base64", "image_ref"] as const;

export function countProvidedSources(input: ImageSourceInput): number {
  return SOURCE_KEYS.filter((key) => {
    const value = input[key];
    return typeof value === "string" && value.trim() !== "";
  }).length;
}

/** Erreur explicite quand 0 ou plusieurs sources sont fournies. */
export function assertSingleSource(input: ImageSourceInput): void {
  const count = countProvidedSources(input);
  if (count === 1) return;
  if (count === 0) {
    throw new VisionError(
      "IMAGE_SOURCE_INVALID",
      "Aucune source d'image fournie.",
      "Fournissez exactement l'un des champs suivants : image_url, image_path, image_base64 (avec mime_type), ou image_ref."
    );
  }
  throw new VisionError(
    "IMAGE_SOURCE_INVALID",
    "Plusieurs sources d'image fournies : une seule est autorisee par image.",
    "Choisissez image_url, image_path, image_base64 ou image_ref."
  );
}

function decodeBase64(raw: string): Buffer {
  const cleaned = raw.replace(/^data:[^;,]+;base64,/i, "").replace(/\s+/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    throw new VisionError(
      "IMAGE_SOURCE_INVALID",
      "image_base64 n'est pas du Base64 valide.",
      "Fournissez la chaine Base64 brute, ou un data URL complet."
    );
  }
  return Buffer.from(cleaned, "base64");
}

export async function resolveImageSource(input: ImageSourceInput, ctx: ResolveContext): Promise<ResolvedImage> {
  assertSingleSource(input);

  if (input.image_ref?.trim()) {
    const ref = input.image_ref.trim();
    const cached = ctx.cache.get(ref);
    if (!cached) {
      throw new VisionError(
        "IMAGE_REF_UNKNOWN",
        "image_ref inconnu ou expire.",
        "Reproduisez l'image avec image_url, image_path ou image_base64, puis reutilisez la nouvelle reference."
      );
    }
    const mime = isSupportedMimeType(cached.mimeType) ? cached.mimeType : null;
    if (!mime) {
      throw new VisionError("IMAGE_FORMAT_UNSUPPORTED", "L'image mise en cache a un format inattendu.");
    }
    return { data: cached.data, mimeType: mime, fromCache: true, label: cached.label };
  }

  if (input.image_url?.trim()) {
    const rawUrl = input.image_url.trim();
    const safe = await assertUrlIsSafe(rawUrl, {
      allowPrivate: ctx.allowPrivateUrls,
      ...(ctx.lookup ? { lookup: ctx.lookup } : {})
    });
    const fetched = await fetchImageFromUrl(rawUrl, {
      maxBytes: ctx.maxImageBytes,
      timeoutMs: ctx.timeoutMs,
      allowPrivate: ctx.allowPrivateUrls,
      ...(ctx.lookup ? { lookup: ctx.lookup } : {}),
      ...(ctx.fetchImpl ? { fetchImpl: ctx.fetchImpl } : {})
    });
    const guard = checkMimeConsistency(fetched.data, sniffImageMime(fetched.data) ?? undefined);
    if (guard) throw new VisionError("IMAGE_FORMAT_UNSUPPORTED", guard.error);
    const mimeType = sniffImageMime(fetched.data);
    if (!mimeType) throw new VisionError("IMAGE_FORMAT_UNSUPPORTED", "Format d'image non reconnu.");
    return { data: fetched.data, mimeType, fromCache: false, label: `image distante (${safe.host})` };
  }

  if (input.image_path?.trim()) {
    const { data, realPath } = await readLocalImage(input.image_path.trim(), {
      allowedDirs: ctx.allowedLocalDirs,
      maxBytes: ctx.maxImageBytes
    });
    const guard = checkMimeConsistency(data, data.length > 0 ? sniffImageMime(data) ?? undefined : undefined);
    if (guard) throw new VisionError("IMAGE_FORMAT_UNSUPPORTED", guard.error);
    const mimeType = sniffImageMime(data);
    if (!mimeType) throw new VisionError("IMAGE_FORMAT_UNSUPPORTED", "Format d'image non reconnu.");
    return { data, mimeType, fromCache: false, label: `fichier local (${oneLine(realPath.split(/[\\/]/).pop() ?? "image", 80)})` };
  }

  if (input.image_base64?.trim()) {
    if (!input.mime_type) {
      throw new VisionError(
        "IMAGE_SOURCE_INVALID",
        "mime_type est obligatoire avec image_base64.",
        "Indiquez image/png, image/jpeg ou image/webp."
      );
    }
    if (!isSupportedMimeType(input.mime_type)) {
      throw new VisionError(
        "IMAGE_FORMAT_UNSUPPORTED",
        `mime_type "${input.mime_type}" non pris en charge. Valeurs acceptees : image/png, image/jpeg, image/webp.`
      );
    }
    const data = decodeBase64(input.image_base64);
    if (data.byteLength === 0) {
      throw new VisionError("IMAGE_SOURCE_INVALID", "image_base64 est vide.");
    }
    if (data.byteLength > ctx.maxImageBytes) {
      throw new VisionError(
        "IMAGE_TOO_LARGE",
        `L'image fait ${Math.round(data.byteLength / 1024)} Ko, au-dela de la limite de ${Math.round(
          ctx.maxImageBytes / 1024
        )} Ko.`
      );
    }
    const guard = checkMimeConsistency(data, input.mime_type);
    if (guard) throw new VisionError("IMAGE_FORMAT_UNSUPPORTED", guard.error);
    return { data, mimeType: input.mime_type, fromCache: false, label: "image Base64" };
  }

  throw new VisionError(
    "IMAGE_SOURCE_INVALID",
    "Aucune source d'image exploitable.",
    "Fournissez image_url, image_path, image_base64 (avec mime_type) ou image_ref."
  );
}

/** Mise en cache d'une image resolue et fabrication de la reference publique. */
export function cacheResolvedImage(
  image: ResolvedImage,
  ref: string | undefined,
  cache: ImageCache
): { imageRef: string | null; created: boolean } {
  if (image.fromCache) return { imageRef: ref ?? null, created: false };
  const entry = cache.put(image.mimeType, image.data, image.label);
  return { imageRef: entry.ref, created: true };
}
