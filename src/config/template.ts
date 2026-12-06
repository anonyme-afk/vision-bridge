/** Modele de fichier de configuration ecrit par `setup`. */

export const DEFAULT_CONFIG_HEADER = `Vision Bridge - configuration locale
Genere par "vision-bridge setup". Ne pas versionner ce fichier.
La cle API ci-dessous ne doit jamais etre partagee ni collee dans une conversation.`;

export const SETUP_KEYS = [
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
