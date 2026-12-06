import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport } from "@modelcontextprotocol/client";
import type { McpServer } from "@modelcontextprotocol/server";
import { TEST_IMAGE_BYTES } from "../../src/images/test-image.js";
import { buildServer } from "../../src/server.js";
import { VisionRuntime } from "../../src/tools/runtime.js";

export interface HarnessOptions {
  apiBaseUrl: string;
  allowedLocalDirs?: string[];
  extraEnv?: Record<string, string>;
  /** Horloge injectable pour tester l'expiration du cache. */
  now?: () => number;
  cacheTtlMs?: number;
}

export interface Harness {
  client: Client;
  runtime: VisionRuntime;
  server: McpServer;
  root: string;
  imagesDir: string;
  imagePath: string;
  close(): Promise<void>;
}

/** Cree un repertoire temporaire isole, hors du depot. */
export async function makeTempRoot(): Promise<string> {
  return mkdtemp(path.join(tmpdir(), "vision-bridge-test-"));
}

/** Ecrit l'image PNG de test dans un fichier. */
export async function writeTestPng(filePath: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, TEST_IMAGE_BYTES);
}

export async function createHarness(options: HarnessOptions): Promise<Harness> {
  const root = await makeTempRoot();
  const imagesDir = path.join(root, "images");
  const imagePath = path.join(imagesDir, "capture.png");
  await writeTestPng(imagePath);

  const env: Record<string, string> = {
    VISION_API_BASE_URL: `${options.apiBaseUrl}/v1`,
    VISION_API_KEY: "sk-test-secret-value",
    VISION_MODEL: "fake-vision-model",
    VISION_ALLOWED_LOCAL_DIRS: (options.allowedLocalDirs ?? [imagesDir]).join(path.delimiter),
    VISION_TIMEOUT_MS: "5000",
    ...options.extraEnv
  };
  if (options.cacheTtlMs) env.VISION_CACHE_TTL_MS = String(options.cacheTtlMs);

  const runtime = new VisionRuntime({
    config: {
      env,
      configPath: path.join(root, "absent.env"),
      fileExists: () => false
    },
    ...(options.now ? { now: options.now } : {})
  });

  const server = buildServer(runtime);
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "vision-bridge-test", version: "1.0.0" });
  await client.connect(clientTransport);

  return {
    client,
    runtime,
    server,
    root,
    imagesDir,
    imagePath,
    close: async () => {
      await client.close();
      await server.close();
    }
  };
}
