export const SERVER_NAME = "vision-bridge";
export const SERVER_VERSION = "1.0.0";

export const SUPPORTED_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export type SupportedMimeType = (typeof SUPPORTED_MIME_TYPES)[number];

export const DEFAULTS = {
  apiFormat: "openai-compatible" as const,
  apiPath: "/chat/completions",
  timeoutMs: 90_000,
  maxImageMb: 10,
  maxTokensParam: "max_tokens" as const,
  maxOutputTokens: 1_500,
  maxOutputTokensCap: 4_000,
  defaultDetail: "auto" as const,
  cacheTtlMs: 30 * 60 * 1000,
  cacheMaxItems: 20,
  cacheMaxMb: 200,
  maxImages: 4,
  allowPrivateUrls: false,
  maxRedirects: 3,
  maxUrlLength: 2_048,
  maxQuestionLength: 4_000
} as const;

export const ENV_KEYS = [
  "VISION_API_BASE_URL",
  "VISION_API_KEY",
  "VISION_MODEL",
  "VISION_API_FORMAT",
  "VISION_API_PATH",
  "VISION_TIMEOUT_MS",
  "VISION_MAX_IMAGE_MB",
  "VISION_ALLOWED_LOCAL_DIRS",
  "VISION_MAX_TOKENS_PARAM",
  "VISION_MAX_OUTPUT_TOKENS",
  "VISION_MAX_OUTPUT_TOKENS_CAP",
  "VISION_DEFAULT_DETAIL",
  "VISION_CACHE_TTL_MS",
  "VISION_CACHE_MAX_ITEMS",
  "VISION_CACHE_MAX_MB",
  "VISION_MAX_IMAGES",
  "VISION_ALLOW_PRIVATE_URLS"
] as const;
