/**
 * Faux serveur d'API de vision pour les tests et le smoke test.
 * Aucune cle reelle, aucun cout : il repond au format OpenAI Chat Completions.
 */

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

export type FakeMode =
  | "ok"
  | "unauthorized"
  | "forbidden"
  | "not-found"
  | "rate-limit"
  | "no-vision"
  | "non-json"
  | "empty"
  | "hang";

export interface CapturedRequest {
  body: Record<string, unknown>;
  authorization: string | undefined;
  contentType: string | undefined;
  path: string;
}

export interface FakeVisionServer {
  baseUrl: string;
  requests: CapturedRequest[];
  lastRequest(): CapturedRequest | undefined;
  close(): Promise<void>;
}

export interface FakeVisionOptions {
  mode?: FakeMode;
  answer?: string;
  model?: string;
  delayMs?: number;
}

async function readBody(req: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, { "content-type": "application/json", "content-length": Buffer.byteLength(body) });
  res.end(body);
}

export async function startFakeVisionServer(options: FakeVisionOptions = {}): Promise<FakeVisionServer> {
  const mode = options.mode ?? "ok";
  const answer = options.answer ?? "rouge";
  const model = options.model ?? "fake-vision-model";
  const requests: CapturedRequest[] = [];
  const hanging = new Set<ServerResponse>();

  const server = createServer(async (req, res) => {
    const raw = await readBody(req);
    let body: Record<string, unknown> = {};
    try {
      body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
      body = { unparsed: raw.slice(0, 200) };
    }
    requests.push({
      body,
      authorization: req.headers.authorization,
      contentType: req.headers["content-type"],
      path: req.url ?? "/"
    });

    if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));

    switch (mode) {
      case "unauthorized":
        sendJson(res, 401, { error: { message: "Invalid API key provided: sk-test", type: "invalid_request_error" } });
        return;
      case "forbidden":
        sendJson(res, 403, { error: { message: "Model not available for this account" } });
        return;
      case "not-found":
        sendJson(res, 404, { error: { message: "Unknown endpoint" } });
        return;
      case "rate-limit":
        sendJson(res, 429, { error: { message: "Rate limit reached for requests" } });
        return;
      case "no-vision":
        sendJson(res, 400, {
          error: { message: "This model does not support image content in messages", type: "invalid_request_error" }
        });
        return;
      case "non-json":
        res.writeHead(200, { "content-type": "text/html" });
        res.end("<html><body>Not an API</body></html>");
        return;
      case "empty":
        sendJson(res, 200, {
          model,
          choices: [{ message: { role: "assistant", content: "" }, finish_reason: "stop" }]
        });
        return;
      case "hang":
        hanging.add(res);
        return;
      case "ok":
      default:
        sendJson(res, 200, {
          id: "chatcmpl-fake",
          object: "chat.completion",
          model,
          choices: [
            {
              index: 0,
              message: { role: "assistant", content: answer },
              finish_reason: "stop"
            }
          ],
          usage: { prompt_tokens: 123, completion_tokens: 4, total_tokens: 127 }
        });
        return;
    }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    requests,
    lastRequest: () => requests[requests.length - 1],
    close: async () => {
      for (const res of hanging) res.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };
}

/** Petit serveur qui sert toujours la meme image PNG, pour tester image_url. */
export async function startStaticImageServer(png: Buffer): Promise<{ url: string; close(): Promise<void> }> {
  const server = createServer((_req, res) => {
    res.writeHead(200, { "content-type": "image/png", "content-length": png.byteLength });
    res.end(png);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${address.port}/image.png`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve()))
  };
}

/** Extrait les blocs texte d'une reponse callTool. */
export function textOf(result: { content?: unknown }): string {
  const content = result.content;
  if (!Array.isArray(content)) return "";
  return content
    .map((block) =>
      block && typeof block === "object" && "type" in block && (block as { type: string }).type === "text"
        ? String((block as { text?: unknown }).text ?? "")
        : ""
    )
    .join("\n");
}
