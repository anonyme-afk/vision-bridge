/**
 * Démarrage différé du runtime pour le transport stdio.
 *
 * La configuration est lue paresseusement : le serveur démarre donc même si
 * elle est absente, et les outils renvoient un diagnostic explicite au lieu de
 * faire échouer le démarrage (un client MCP montrerait sinon un serveur mort).
 */

import type { McpServer } from "@modelcontextprotocol/server";
import { buildServer } from "./server.js";
import { VisionRuntime } from "./tools/runtime.js";

export class RuntimeOnDemand {
  private runtime: VisionRuntime | null = null;

  private get value(): VisionRuntime {
    if (!this.runtime) this.runtime = new VisionRuntime();
    return this.runtime;
  }

  server(): McpServer {
    return buildServer(this.value);
  }
}
