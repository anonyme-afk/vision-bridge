/**
 * Chargement de la configuration.
 *
 * Ordre de resolution, du plus prioritaire au moins prioritaire :
 *   1. variables d'environnement du processus
 *   2. fichier de configuration local (voir config/paths.ts)
 *   3. valeurs par defaut de l'application
 *
 * Une variable d'environnement vide ("") est ignoree : elle ne masque pas la
 * valeur du fichier. Le fichier lui-meme n'est jamais ecrit par ce module.
 */

import { readFileSync } from "node:fs";
import { ENV_KEYS } from "../constants.js";
import { parseEnvContent } from "./env-file.js";
import { defaultConfigPath } from "./paths.js";

export type ConfigOrigin = "env" | "file" | "default" | "missing";

export interface LoadedRawConfig {
  /** Valeurs resolues, cle = nom de variable. */
  values: Record<string, string | undefined>;
  /** Provenance de chaque valeur, pour l'affichage de diagnostic. */
  origins: Record<string, ConfigOrigin>;
  file: {
    path: string;
    exists: boolean;
    readError?: string;
  };
}

export interface LoadConfigOptions {
  env?: NodeJS.ProcessEnv;
  configPath?: string;
  /** Injectable pour les tests. */
  readFile?: (path: string) => string;
  /** Injectable pour les tests. */
  fileExists?: (path: string) => boolean;
}

function defaultFileExists(path: string): boolean {
  try {
    readFileSync(path, { encoding: "utf8", flag: "r" });
    return true;
  } catch {
    return false;
  }
}

export function loadRawConfig(options: LoadConfigOptions = {}): LoadedRawConfig {
  const env = options.env ?? process.env;
  const configPath = options.configPath ?? defaultConfigPath(env);
  const readFile = options.readFile ?? ((path: string) => readFileSync(path, "utf8"));
  const fileExists = options.fileExists ?? defaultFileExists;

  let fileValues: Record<string, string> = {};
  let exists = false;
  let readError: string | undefined;

  if (fileExists(configPath)) {
    exists = true;
    try {
      fileValues = parseEnvContent(readFile(configPath));
    } catch (error) {
      readError = error instanceof Error ? error.message : String(error);
    }
  }

  const values: Record<string, string | undefined> = {};
  const origins: Record<string, ConfigOrigin> = {};

  for (const key of ENV_KEYS) {
    const fromEnv = env[key];
    const fromFile = fileValues[key];
    if (typeof fromEnv === "string" && fromEnv.trim() !== "") {
      values[key] = fromEnv.trim();
      origins[key] = "env";
    } else if (typeof fromFile === "string" && fromFile.trim() !== "") {
      values[key] = fromFile.trim();
      origins[key] = "file";
    } else {
      values[key] = undefined;
      origins[key] = "missing";
    }
  }

  return {
    values,
    origins,
    file: { path: configPath, exists, ...(readError ? { readError } : {}) }
  };
}
