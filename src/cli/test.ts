/** `vision-bridge test` : test de connexion avec une image reelle. */

import { inspectWithOptions } from "../config/validate-config.js";
import { configPathFromArgs } from "./index.js";
import { runConnectionTest, formatConnectionReport } from "../tools/test-vision-connection.js";
import { createProvider } from "../providers/index.js";
import { VisionRuntime } from "../tools/runtime.js";

export async function runTest(args: string[]): Promise<number> {
  const configPath = configPathFromArgs(args);
  const runtime = new VisionRuntime({ config: configPath ? { configPath } : {} });
  const inspection = inspectWithOptions(configPath ? { configPath } : {});

  if (!inspection.config) {
    process.stderr.write("Configuration incomplete ou invalide :\n");
    for (const problem of inspection.problems) process.stderr.write(`- ${problem}\n`);
    process.stderr.write("\nCorrigez avec : npx vision-bridge setup\n");
    return 1;
  }

  process.stdout.write("Test de connexion Vision Bridge (image de test incluse)...\n");
  const report = await runConnectionTest(runtime.config, createProvider(runtime.config));
  process.stdout.write(`${formatConnectionReport(report)}\n`);
  return report.ok ? 0 : 1;
}
