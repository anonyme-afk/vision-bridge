#!/usr/bin/env node
/**
 * Point d'entree de Vision Bridge.
 *
 *   vision-bridge                -> serveur MCP sur stdio (usage normal d'un client MCP)
 *   vision-bridge serve          -> idem, explicite
 *   vision-bridge setup          -> assistant de configuration
 *   vision-bridge test           -> test de connexion (avec image)
 *   vision-bridge status         -> etat de la configuration
 *   vision-bridge install-skill  -> installe la Skill vision-assistant
 *   vision-bridge help           -> aide
 *
 * stdout ne doit JAMAIS etre ecrit quand le mode stdio MCP est actif : il porte
 * le flux JSON-RPC. Tous les messages de diagnostic passent par stderr.
 */

import { runCli } from "./cli/index.js";

const args = process.argv.slice(2);
const command = args[0] ?? "serve";

async function main(): Promise<void> {
  if (command === "serve" || command === "--stdio") {
    // Import differe : le mode serveur ne charge pas les modules CLI.
    const { serveStdio } = await import("@modelcontextprotocol/server/stdio");
    const { RuntimeOnDemand } = await import("./server-runtime.js");
    const runtime = new RuntimeOnDemand();
    serveStdio(() => runtime.server(), {
      onerror: (error) => {
        process.stderr.write(`[vision-bridge] erreur de transport : ${error.message}\n`);
      }
    });
    process.stderr.write("[vision-bridge] serveur MCP pret (stdio)\n");
    return;
  }

  const code = await runCli(command, args.slice(1));
  process.exitCode = code;
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`[vision-bridge] erreur fatale : ${message}\n`);
  process.exitCode = 1;
});
