/**
 * Validation et normalisation de la configuration.
 *
 * Two niveaux :
 *  - `inspectConfig` : ne jette jamais, renvoie l'erreur et les avertissements.
 *    Utilise par get_vision_status et le CLI pour afficher un diagnostic.
 *  - `requireConfig` : jette une VisionError explicite quand la configuration
 *    est absente ou invalide. Utilise par les outils qui appellent le reseau.
 */

import path from "node:path";
import { existsSync, statSync } from "node:fs";
import { DEFAULTS } from "../constants.js";
import { VisionError } from "../errors.js";
import { redactSecret, sanitizeUrlForDisplay } from "../util/redact.js";
import type { LoadedRawConfig } from "./load-config.js";
import { loadRawConfig, type LoadConfigOptions } from "./load-config.js";

export type ApiFormat = "openai-compatible";
export type DetailLevel = "low" | "auto" | "high";
export type MaxTokensParam = "max_tokens" | "max_completion_tokens";

export interface VisionConfig {
  baseUrl: string;
  /** URL finale de l'endpoint, deja normalisee (pas de /v1/v1 ni de double slash). */
  endpointUrl: string;
  apiKey: string;
  model: string;
  apiFormat: ApiFormat;
  apiPath: string;
  timeoutMs: number;
  maxImageBytes: number;
  allowedLocalDirs: string[];
  maxTokensParam: MaxTokensParam;
  maxOutputTokens: number;
  maxOutputTokensCap: number;
  defaultDetail: DetailLevel;
  cacheTtlMs: number;
  cacheMaxItems: number;
  cacheMaxBytes: number;
  maxImages: number;
  allowPrivateUrls: boolean;
}

export interface ConfigInspection {
  ok: boolean;
  config: VisionConfig | null;
  problems: string[];
  warnings: string[];
  raw: LoadedRawConfig;
}

const DETAIL_LEVELS: readonly DetailLevel[] = ["low", "auto", "high"];

/** Construit l'URL de l'endpoint en evitant les doublons de version ou de chemin. */
export function buildEndpointUrl(baseUrl: string, apiPath: string): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  let suffix = apiPath.trim();
  if (!suffix.startsWith("/")) suffix = `/${suffix}`;
  suffix = suffix.replace(/\/{2,}/g, "/");

  if (base.endsWith(suffix)) return base;

  const baseVersion = /\/v\d+$/.exec(base);
  const pathVersion = /^\/v\d+(?=\/)/.exec(suffix);
  if (baseVersion && pathVersion) {
    suffix = suffix.slice(pathVersion[0].length);
  }
  return `${base}${suffix}`;
}

function parsePositiveInt(
  value: string | undefined,
  fallback: number,
  key: string,
  problems: string[],
  options: { min?: number; max?: number } = {}
): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed <= 0) {
    problems.push(`${key} doit etre un entier positif (valeur recue : "${value}").`);
    return fallback;
  }
  if (options.min !== undefined && parsed < options.min) {
    problems.push(`${key} doit valoir au moins ${options.min}.`);
    return fallback;
  }
  if (options.max !== undefined && parsed > options.max) {
    problems.push(`${key} doit valoir au plus ${options.max}.`);
    return fallback;
  }
  return parsed;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  const normalized = value.trim().toLowerCase();
  if (["1", "true", "yes", "oui", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "non", "off"].includes(normalized)) return false;
  return fallback;
}

export function validateBaseUrl(raw: string): { url: URL | null; problem?: string } {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { url: null, problem: "VISION_API_BASE_URL n'est pas une URL valide." };
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { url: null, problem: "VISION_API_BASE_URL doit commencer par https:// (ou http:// en local)." };
  }
  if (url.username || url.password) {
    return { url: null, problem: "VISION_API_BASE_URL ne doit pas contenir d'identifiants." };
  }
  if (url.search || url.hash) {
    return { url: null, problem: "VISION_API_BASE_URL ne doit pas contenir de parametres de requete ni de fragment." };
  }
  return { url };
}

export function inspectConfig(raw: LoadedRawConfig = loadRawConfig()): ConfigInspection {
  const problems: string[] = [];
  const warnings: string[] = [];
  const v = raw.values;

  if (raw.file.readError) {
    problems.push(`Le fichier de configuration ${raw.file.path} est illisible : ${raw.file.readError}`);
  }

  const baseUrl = v.VISION_API_BASE_URL?.trim();
  if (!baseUrl) {
    problems.push(
      "VISION_API_BASE_URL n'est pas definie. Lancez `npx vision-bridge setup` ou renseignez le fichier de configuration."
    );
  }

  let normalizedBase = "";
  let endpointUrl = "";
  if (baseUrl) {
    const { url, problem } = validateBaseUrl(baseUrl);
    if (problem || !url) {
      problems.push(problem ?? "VISION_API_BASE_URL invalide.");
    } else {
      normalizedBase = `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "")}`;
      if (url.protocol === "http:") {
        warnings.push("L'API est appelee en HTTP non chiffre : la cle et les images circulent en clair.");
      }
    }
  }

  const apiPathRaw = v.VISION_API_PATH ?? DEFAULTS.apiPath;
  if (!apiPathRaw.startsWith("/") && !apiPathRaw.startsWith("http")) {
    warnings.push(`VISION_API_PATH devrait commencer par "/" (recu : "${apiPathRaw}").`);
  }
  if (apiPathRaw.startsWith("http")) {
    problems.push("VISION_API_PATH doit etre un chemin (/chat/completions), pas une URL complete.");
  }

  if (normalizedBase) endpointUrl = buildEndpointUrl(normalizedBase, apiPathRaw);

  const apiKey = v.VISION_API_KEY ?? "";
  if (!apiKey) {
    problems.push("VISION_API_KEY n'est pas definie. Renseignez-la dans le terminal avec `npx vision-bridge setup`.");
  }

  const model = v.VISION_MODEL?.trim();
  if (!model) {
    problems.push("VISION_MODEL n'est pas defini : indiquez l'identifiant exact du modele de vision.");
  }

  const apiFormatRaw = (v.VISION_API_FORMAT ?? DEFAULTS.apiFormat).toLowerCase();
  if (apiFormatRaw !== "openai-compatible") {
    problems.push(
      `VISION_API_FORMAT "${apiFormatRaw}" n'est pas pris en charge dans cette version (seule valeur : openai-compatible).`
    );
  }

  const maxTokensParamRaw = (v.VISION_MAX_TOKENS_PARAM ?? DEFAULTS.maxTokensParam).toLowerCase();
  if (maxTokensParamRaw !== "max_tokens" && maxTokensParamRaw !== "max_completion_tokens") {
    problems.push("VISION_MAX_TOKENS_PARAM doit valoir max_tokens ou max_completion_tokens.");
  }

  const detailRaw = (v.VISION_DEFAULT_DETAIL ?? DEFAULTS.defaultDetail).toLowerCase();
  if (!DETAIL_LEVELS.includes(detailRaw as DetailLevel)) {
    problems.push("VISION_DEFAULT_DETAIL doit valoir low, auto ou high.");
  }

  const timeoutMs = parsePositiveInt(v.VISION_TIMEOUT_MS, DEFAULTS.timeoutMs, "VISION_TIMEOUT_MS", problems, {
    min: 1_000,
    max: 600_000
  });
  const maxImageMb = parsePositiveInt(v.VISION_MAX_IMAGE_MB, DEFAULTS.maxImageMb, "VISION_MAX_IMAGE_MB", problems, {
    max: 100
  });
  const maxOutputTokens = parsePositiveInt(
    v.VISION_MAX_OUTPUT_TOKENS,
    DEFAULTS.maxOutputTokens,
    "VISION_MAX_OUTPUT_TOKENS",
    problems,
    { max: 32_000 }
  );
  const cap = parsePositiveInt(
    v.VISION_MAX_OUTPUT_TOKENS_CAP,
    DEFAULTS.maxOutputTokensCap,
    "VISION_MAX_OUTPUT_TOKENS_CAP",
    problems,
    { max: 32_000 }
  );
  const cacheTtlMs = parsePositiveInt(v.VISION_CACHE_TTL_MS, DEFAULTS.cacheTtlMs, "VISION_CACHE_TTL_MS", problems, {
    min: 10_000
  });
  const cacheMaxItems = parsePositiveInt(
    v.VISION_CACHE_MAX_ITEMS,
    DEFAULTS.cacheMaxItems,
    "VISION_CACHE_MAX_ITEMS",
    problems,
    { max: 500 }
  );
  const cacheMaxMb = parsePositiveInt(v.VISION_CACHE_MAX_MB, DEFAULTS.cacheMaxMb, "VISION_CACHE_MAX_MB", problems, {
    max: 5_000
  });
  const maxImages = parsePositiveInt(v.VISION_MAX_IMAGES, DEFAULTS.maxImages, "VISION_MAX_IMAGES", problems, {
    min: 2,
    max: 8
  });
  const allowPrivateUrls = parseBoolean(v.VISION_ALLOW_PRIVATE_URLS, DEFAULTS.allowPrivateUrls);
  if (allowPrivateUrls) {
    warnings.push(
      "VISION_ALLOW_PRIVATE_URLS est actif : les URL privees sont autorisees. A reserver aux tests locaux."
    );
  }

  const allowedLocalDirs: string[] = [];
  const dirsRaw = v.VISION_ALLOWED_LOCAL_DIRS ?? "";
  if (dirsRaw.trim()) {
    for (const entry of dirsRaw.split(path.delimiter)) {
      const trimmed = entry.trim();
      if (!trimmed) continue;
      const resolved = path.resolve(trimmed);
      if (!path.isAbsolute(resolved)) {
        warnings.push(`Repertoire ignore car non absolu : ${trimmed}`);
        continue;
      }
      if (!existsSync(resolved)) {
        warnings.push(`Repertoire autorise introuvable : ${resolved}`);
        continue;
      }
      try {
        if (!statSync(resolved).isDirectory()) {
          warnings.push(`Repertoire autorise ignore (ce n'est pas un dossier) : ${resolved}`);
          continue;
        }
      } catch {
        warnings.push(`Repertoire autorise illisible : ${resolved}`);
        continue;
      }
      allowedLocalDirs.push(resolved);
    }
  }
  if (allowedLocalDirs.length === 0) {
    warnings.push(
      "Aucun repertoire local autorise (VISION_ALLOWED_LOCAL_DIRS) : seules les URL et les donnees Base64 sont acceptees."
    );
  }

  const ok = problems.length === 0;
  const config: VisionConfig | null =
    ok && normalizedBase && endpointUrl
      ? {
          baseUrl: normalizedBase,
          endpointUrl,
          apiKey,
          model: model ?? "",
          apiFormat: "openai-compatible",
          apiPath: apiPathRaw,
          timeoutMs,
          maxImageBytes: maxImageMb * 1024 * 1024,
          allowedLocalDirs,
          maxTokensParam: maxTokensParamRaw === "max_completion_tokens" ? "max_completion_tokens" : "max_tokens",
          maxOutputTokens: Math.min(maxOutputTokens, cap),
          maxOutputTokensCap: cap,
          defaultDetail: DETAIL_LEVELS.includes(detailRaw as DetailLevel)
            ? (detailRaw as DetailLevel)
            : DEFAULTS.defaultDetail,
          cacheTtlMs,
          cacheMaxItems,
          cacheMaxBytes: cacheMaxMb * 1024 * 1024,
          maxImages,
          allowPrivateUrls
        }
      : null;

  return { ok, config, problems, warnings, raw };
}

export function inspectWithOptions(options: LoadConfigOptions = {}): ConfigInspection {
  return inspectConfig(loadRawConfig(options));
}

export function requireConfig(options: LoadConfigOptions = {}): VisionConfig {
  const inspection = inspectWithOptions(options);
  if (!inspection.config) {
    const details = inspection.problems.map((problem) => `- ${problem}`).join("\n");
    throw new VisionError(
      "CONFIG_INVALID",
      `Configuration Vision Bridge incomplete ou invalide.\n${details}`,
      "Lancez `npx vision-bridge setup` dans un terminal, puis `npx vision-bridge test`."
    );
  }
  return inspection.config;
}

/** Resume sans secret, destine a get_vision_status. */
export function describeConfigSafely(inspection: ConfigInspection): Record<string, unknown> {
  const cfg = inspection.config;
  const v = inspection.raw.values;
  const base = v.VISION_API_BASE_URL ? sanitizeUrlForDisplay(v.VISION_API_BASE_URL) : null;
  return {
    configured: inspection.ok,
    apiFormat: cfg?.apiFormat ?? v.VISION_API_FORMAT ?? DEFAULTS.apiFormat,
    model: cfg?.model ?? v.VISION_MODEL ?? null,
    baseUrl: base,
    endpointUrl: cfg ? sanitizeUrlForDisplay(cfg.endpointUrl) : null,
    apiKeyConfigured: Boolean(v.VISION_API_KEY),
    apiKeyPreview: v.VISION_API_KEY ? redactSecret("****", v.VISION_API_KEY) : null,
    configFile: { path: inspection.raw.file.path, exists: inspection.raw.file.exists },
    origins: inspection.raw.origins,
    timeoutMs: cfg?.timeoutMs ?? DEFAULTS.timeoutMs,
    maxImageBytes: cfg?.maxImageBytes ?? DEFAULTS.maxImageMb * 1024 * 1024,
    maxOutputTokens: cfg?.maxOutputTokens ?? DEFAULTS.maxOutputTokens,
    defaultDetail: cfg?.defaultDetail ?? DEFAULTS.defaultDetail,
    allowedLocalDirs: cfg?.allowedLocalDirs ?? [],
    privateUrlsAllowed: cfg?.allowPrivateUrls ?? DEFAULTS.allowPrivateUrls,
    cache: cfg
      ? { ttlMs: cfg.cacheTtlMs, maxItems: cfg.cacheMaxItems, maxBytes: cfg.cacheMaxBytes }
      : null,
    problems: inspection.problems,
    warnings: inspection.warnings
  };
}
