/**
 * Fabrique du serveur MCP.
 *
 * Une instance neuve par connexion : c'est le contrat du SDK v2 pour les
 * transports (stdio aujourd'hui, HTTP plus tard). La configuration, le cache et
 * le fournisseur vivent dans le runtime partage du processus, cree une fois.
 */

import { McpServer } from "@modelcontextprotocol/server";
import { SERVER_NAME, SERVER_VERSION } from "./constants.js";
import { registerAnalyzeImage } from "./tools/analyze-image.js";
import { registerCompareImages } from "./tools/compare-images.js";
import { registerDescribeImage } from "./tools/describe-image.js";
import type { VisionRuntime } from "./tools/runtime.js";
import {
  registerForgetImage,
  registerGetVisionStatus,
  registerTestVisionConnection
} from "./tools/status-and-maintenance.js";

export function buildServer(runtime: VisionRuntime): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  registerAnalyzeImage(server, runtime);
  registerDescribeImage(server, runtime);
  registerCompareImages(server, runtime);
  registerTestVisionConnection(server, runtime);
  registerForgetImage(server, runtime);
  registerGetVisionStatus(server, runtime);
  return server;
}
