/** `vision-bridge status` : etat de la configuration, sans secret. */

import { describeConfigSafely, inspectWithOptions } from "../config/validate-config.js";
import { configPathFromArgs } from "./index.js";

export async function runStatus(args: string[]): Promise<number> {
  const configPath = configPathFromArgs(args);
  const inspection = inspectWithOptions(configPath ? { configPath } : {});
  const summary = describeConfigSafely(inspection);

  const lines = [
    `Etat          : ${inspection.ok ? "configure" : "NON configure"}`,
    `Fichier       : ${inspection.raw.file.path} (${inspection.raw.file.exists ? "existe" : "absent"})`,
    `Format        : ${String(summary.apiFormat)}`,
    `Modele        : ${summary.model ?? "(non defini)"}`,
    `Endpoint      : ${summary.endpointUrl ?? "(non defini)"}`,
    `Cle API       : ${summary.apiKeyConfigured ? "presente" : "absente"}`,
    `Timeout       : ${(summary.timeoutMs as number) / 1000} s`,
    `Taille image  : ${((summary.maxImageBytes as number) / (1024 * 1024)).toFixed(1)} Mo`,
    `Dossiers      : ${(summary.allowedLocalDirs as string[]).join(", ") || "aucun"}`
  ];
  process.stdout.write(`${lines.join("\n")}\n`);

  if (inspection.problems.length > 0) {
    process.stdout.write("\nProblemes :\n");
    for (const problem of inspection.problems) process.stdout.write(`- ${problem}\n`);
  }
  if (inspection.warnings.length > 0) {
    process.stdout.write("\nAvertissements :\n");
    for (const warning of inspection.warnings) process.stdout.write(`- ${warning}\n`);
  }
  return inspection.ok ? 0 : 1;
}
