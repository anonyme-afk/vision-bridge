/** Aides communes aux outils MCP : resultats lisibles et erreurs exploitables. */

import type { CallToolResult } from "@modelcontextprotocol/server";
import { formatToolError } from "../errors.js";

export function textResult(text: string): CallToolResult {
  return { content: [{ type: "text", text }] };
}

export function errorResult(message: string): CallToolResult {
  return { isError: true, content: [{ type: "text", text: message }] };
}

/** Enveloppe un handler : toute erreur devient un resultat isError lisible. */
export async function runTool(action: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await action();
  } catch (error) {
    return errorResult(formatToolError(error));
  }
}

/** Extrait le signal d'annulation du contexte MCP quand il est disponible. */
export function requestSignal(ctx: unknown): AbortSignal | undefined {
  const candidate = (ctx as { mcpReq?: { signal?: unknown } } | undefined)?.mcpReq?.signal;
  return candidate instanceof AbortSignal ? candidate : undefined;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
