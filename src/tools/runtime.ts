/**
 * Etat partage du serveur : configuration resolue, cache d'images, fournisseur.
 *
 * Cree une fois au demarrage et partage par toutes les instances de serveur,
 * conformement aux bonnes pratiques du SDK MCP (la factory reste peu couteuse).
 */

import type { LoadConfigOptions } from "../config/load-config.js";
import { inspectWithOptions, type ConfigInspection, type VisionConfig } from "../config/validate-config.js";
import { DEFAULTS } from "../constants.js";
import { VisionError } from "../errors.js";
import { ImageCache } from "../images/image-cache.js";
import { createProvider } from "../providers/index.js";
import type { VisionProvider } from "../providers/provider.js";

export interface VisionRuntimeOptions {
  config?: LoadConfigOptions;
  now?: () => number;
}

export class VisionRuntime {
  private inspectionValue: ConfigInspection;
  private providerValue: VisionProvider | null = null;
  readonly cache: ImageCache;
  private readonly configOptions: LoadConfigOptions;
  private readonly now?: () => number;

  constructor(options: VisionRuntimeOptions = {}) {
    this.configOptions = options.config ?? {};
    if (options.now) this.now = options.now;
    this.inspectionValue = inspectWithOptions(this.configOptions);
    const cfg = this.inspectionValue.config;
    this.cache = new ImageCache({
      ttlMs: cfg?.cacheTtlMs ?? DEFAULTS.cacheTtlMs,
      maxItems: cfg?.cacheMaxItems ?? DEFAULTS.cacheMaxItems,
      maxBytes: cfg?.cacheMaxBytes ?? DEFAULTS.cacheMaxMb * 1024 * 1024,
      ...(this.now ? { now: this.now } : {})
    });
  }

  get inspection(): ConfigInspection {
    return this.inspectionValue;
  }

  /** Recharge la configuration (apres `setup`, par exemple) et vide le fournisseur. */
  refresh(): ConfigInspection {
    this.inspectionValue = inspectWithOptions(this.configOptions);
    this.providerValue = null;
    return this.inspectionValue;
  }

  /** Configuration valide, ou une VisionError explicite. */
  get config(): VisionConfig {
    const cfg = this.inspectionValue.config;
    if (cfg) return cfg;
    const details = this.inspectionValue.problems.map((problem) => `- ${problem}`).join("\n");
    throw new VisionError(
      "CONFIG_INVALID",
      `Configuration Vision Bridge incomplete ou invalide.\n${details || "- configuration absente"}`,
      "Lancez `npx vision-bridge setup` dans un terminal, puis `npx vision-bridge test`."
    );
  }

  get provider(): VisionProvider {
    if (!this.providerValue) this.providerValue = createProvider(this.config);
    return this.providerValue;
  }
}
