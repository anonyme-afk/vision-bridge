/**
 * Assistant de configuration.
 *
 * Ecrit un fichier KEY=VALUE dans un dossier de configuration utilisateur, hors du
 * projet, pour eviter de committer une cle. Un fichier existant n'est jamais
 * ecrase sans sauvegarde et confirmation.
 */

import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildEndpointUrl } from "../config/validate-config.js";
import { CONFIG_FILE_ENV, defaultConfigPath } from "../config/paths.js";
import { parseEnvContent, serializeEnvFile } from "../config/env-file.js";
import { DEFAULT_CONFIG_HEADER, SETUP_KEYS } from "../config/template.js";
import { configPathFromArgs } from "./index.js";
import { createPrompter } from "./ui.js";

const FORMATS = ["openai-compatible"] as const;

export async function runSetup(args: string[]): Promise<number> {
  const nonInteractive = args.includes("--non-interactive");
  const configPath = configPathFromArgs(args) ?? defaultConfigPath();
  const existing = await readOptional(configPath);
  const existingValues = existing ? parseEnvContent(existing) : {};

  let values: Record<string, string>;

  if (nonInteractive) {
    values = collectFromEnvironment(existingValues);
    if (!values.VISION_API_BASE_URL || !values.VISION_API_KEY || !values.VISION_MODEL) {
      process.stderr.write(
        "Mode non interactif : VISION_API_BASE_URL, VISION_API_KEY et VISION_MODEL doivent etre definis dans l'environnement.\n"
      );
      return 1;
    }
  } else {
    const prompter = createPrompter();
    try {
      process.stdout.write(
        [
          "Configuration de Vision Bridge",
          "La cle est saisie ici, dans votre terminal : ne la collez jamais dans une conversation avec un modele.",
          ""
        ].join("\n")
      );

      const baseUrl = await prompter.ask(
        "URL de base de l'API de vision (ex. https://api.fournisseur.com/v1)",
        existingValues.VISION_API_BASE_URL
      );
      const apiKey = await prompter.askSecret(
        existingValues.VISION_API_KEY ? "Cle API (Entree pour conserver la cle existante)" : "Cle API"
      );
      const model = await prompter.ask("Identifiant exact du modele de vision", existingValues.VISION_MODEL);
      const format = await prompter.ask(
        `Format d'API (${FORMATS.join(", ")})`,
        existingValues.VISION_API_FORMAT ?? "openai-compatible"
      );
      const apiPath = await prompter.ask("Chemin de l'endpoint", existingValues.VISION_API_PATH ?? "/chat/completions");

      values = {
        ...existingValues,
        VISION_API_BASE_URL: baseUrl,
        VISION_API_KEY: apiKey || existingValues.VISION_API_KEY || "",
        VISION_MODEL: model,
        VISION_API_FORMAT: format,
        VISION_API_PATH: apiPath
      };
    } finally {
      prompter.close();
    }
  }

  if (!values.VISION_API_PATH) values.VISION_API_PATH = "/chat/completions";
  if (!values.VISION_API_FORMAT) values.VISION_API_FORMAT = "openai-compatible";

  const cleaned: Record<string, string> = {};
  for (const key of SETUP_KEYS) {
    if (values[key] !== undefined) cleaned[key] = values[key]!;
  }

  const changes = diffValues(existingValues, cleaned);
  if (existing && changes.length > 0) {
    process.stdout.write(`\nModifications prevues dans ${configPath} :\n`);
    for (const line of changes) process.stdout.write(`  ${line}\n`);
    const prompter = createPrompter();
    try {
      const ok = await prompter.confirm("Ecrire ces modifications ? Une sauvegarde de l'ancien fichier sera creee.", true);
      if (!ok) {
        process.stdout.write("Aucune modification ecrite.\n");
        return 0;
      }
    } finally {
      prompter.close();
    }
  }

  await mkdir(path.dirname(configPath), { recursive: true });
  if (existing) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const backup = `${configPath}.bak-${stamp}`;
    await copyFile(configPath, backup);
    process.stdout.write(`Sauvegarde : ${backup}\n`);
  }

  await writeFile(configPath, serializeEnvFile(cleaned, DEFAULT_CONFIG_HEADER), { encoding: "utf8", mode: 0o600 });

  process.stdout.write(
    [
      "",
      `Configuration ecrite dans ${configPath}`,
      `Format : ${cleaned.VISION_API_FORMAT} | Modele : ${cleaned.VISION_MODEL}`,
      `Endpoint final : ${buildEndpointUrl(
        cleaned.VISION_API_BASE_URL ?? "",
        cleaned.VISION_API_PATH ?? "/chat/completions"
      )}`,
      `Cle : ${cleaned.VISION_API_KEY ? "enregistree (valeur non affichee)" : "absente"}`,
      "",
      "Etape suivante : testez la connexion avec une vraie image :",
      "  npx vision-bridge test",
      "",
      `Astuce : pour utiliser un autre fichier, definissez ${CONFIG_FILE_ENV}.`,
      ""
    ].join("\n")
  );
  return cleaned.VISION_API_KEY ? 0 : 1;
}

function collectFromEnvironment(existing: Record<string, string>): Record<string, string> {
  const keys = [...SETUP_KEYS];
  const values: Record<string, string> = { ...existing };
  for (const key of keys) {
    const fromEnv = process.env[key];
    if (fromEnv !== undefined && fromEnv.trim() !== "") values[key] = fromEnv.trim();
  }
  return values;
}

function diffValues(before: Record<string, string>, after: Record<string, string>): string[] {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(after)) {
    const previous = before[key];
    if (previous === value) continue;
    if (key === "VISION_API_KEY") {
      lines.push(`${key} : ${previous ? "remplacee" : "ajoutee"}`);
    } else {
      lines.push(`${key} : ${previous ?? "(vide)"} -> ${value}`);
    }
  }
  return lines;
}

async function readOptional(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, "utf8");
  } catch {
    return null;
  }
}
