import { afterEach, describe, expect, it } from "vitest";
import { TEST_IMAGE_BASE64, TEST_IMAGE_BYTES } from "../src/images/test-image.js";
import { createHarness, writeTestPng, type Harness } from "./helpers/harness.js";
import {
  startFakeVisionServer,
  startStaticImageServer,
  textOf,
  type FakeVisionServer
} from "./helpers/fake-vision-server.js";
import path from "node:path";

let harness: Harness | null = null;
let server: FakeVisionServer | null = null;

afterEach(async () => {
  if (harness) await harness.close();
  if (server) await server.close();
  harness = null;
  server = null;
});

async function setup(extraEnv: Record<string, string> = {}, options: { mode?: "ok" | "no-vision" } = {}) {
  server = await startFakeVisionServer({ mode: options.mode ?? "ok", answer: "rouge" });
  harness = await createHarness({ apiBaseUrl: server.baseUrl, extraEnv });
  return { h: harness, s: server };
}

describe("Serveur MCP expose les outils attendus", () => {
  it("liste les six outils", async () => {
    const { h } = await setup();
    const { tools } = await h.client.listTools();
    const names = tools.map((tool) => tool.name).sort();
    expect(names).toEqual([
      "analyze_image",
      "compare_images",
      "describe_image",
      "forget_image",
      "get_vision_status",
      "test_vision_connection"
    ]);
  });

  it("chaque outil a une description et un schema", async () => {
    const { h } = await setup();
    const { tools } = await h.client.listTools();
    for (const tool of tools) {
      expect(tool.description && tool.description.length).toBeGreaterThan(40);
      expect(tool.inputSchema).toBeTruthy();
    }
  });
});

describe("analyze_image", () => {
  it("analyse une image Base64 et renvoie une image_ref", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({
      name: "analyze_image",
      arguments: {
        image_base64: TEST_IMAGE_BASE64,
        mime_type: "image/png",
        question: "Quelle est la couleur dominante ?"
      }
    });
    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text).toContain("rouge");
    expect(text).toMatch(/image_ref : vbi_[0-9a-f]{32}/);
  });

  it("analyse un fichier local autorise", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_path: h.imagePath, question: "Couleur ?" }
    });
    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("rouge");
  });

  it("analyse une URL HTTPS-equivalente (http local autorise explicitement)", async () => {
    // VISION_ALLOW_PRIVATE_URLS est reserve aux tests locaux : c'est le seul
    // moyen de servir une image depuis 127.0.0.1 sans dependre d'Internet.
    const { h } = await setup({ VISION_ALLOW_PRIVATE_URLS: "true" });
    const imageServer = await startStaticImageServer(TEST_IMAGE_BYTES);
    try {
      const result = await h.client.callTool({
        name: "analyze_image",
        arguments: { image_url: imageServer.url, question: "Couleur ?" }
      });
      expect(result.isError).toBeFalsy();
      expect(textOf(result)).toContain("rouge");
    } finally {
      await imageServer.close();
    }
  });

  it("bloque l'URL privee quand VISION_ALLOW_PRIVATE_URLS est desactive", async () => {
    const { h } = await setup();
    const imageServer = await startStaticImageServer(TEST_IMAGE_BYTES);
    try {
      const result = await h.client.callTool({
        name: "analyze_image",
        arguments: { image_url: imageServer.url, question: "Couleur ?" }
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toMatch(/privee|reservee|SSRF/i);
    } finally {
      await imageServer.close();
    }
  });

  it("reutilise l'image_ref pour une question de suivi sans retransmettre l'image", async () => {
    const { h, s } = await setup();
    const first = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png", question: "Couleur ?" }
    });
    const ref = /image_ref : (vbi_[0-9a-f]{32})/.exec(textOf(first))?.[1];
    expect(ref).toBeTruthy();
    const callsAfterFirst = s.requests.length;

    const second = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_ref: ref, question: "Et maintenant, decris la forme." }
    });
    expect(second.isError).toBeFalsy();
    expect(s.requests.length).toBe(callsAfterFirst + 1);
    expect(textOf(second)).toContain(`image_ref : ${ref}`);
  });

  it("refuse deux sources a la fois", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png", image_path: "/tmp/x.png", question: "q" }
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/une seule/i);
  });

  it("refuse l'absence de source", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({ name: "analyze_image", arguments: { question: "q" } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/Aucune source/i);
  });

  it("refuse une image_ref inconnue", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_ref: "vbi_00000000000000000000000000000000", question: "q" }
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("IMAGE_REF_UNKNOWN");
  });

  it("refuse un mime_type absent avec image_base64", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_base64: TEST_IMAGE_BASE64, question: "q" }
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("mime_type");
  });

  it("refuse un mime_type incoherent avec le contenu", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_base64: TEST_IMAGE_BASE64, mime_type: "image/jpeg", question: "q" }
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/declare/i);
  });

  it("refuse un chemin hors dossier autorise", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_path: path.join(h.root, "autre", "image.png"), question: "q" }
    });
    expect(result.isError).toBe(true);
  });

  it("refuse un format non supporte", async () => {
    const { h } = await setup();
    const gif = Buffer.from("GIF89a" + "0".repeat(40), "ascii").toString("base64");
    const result = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_base64: gif, mime_type: "image/png", question: "q" }
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/GIF|non reconnu/i);
  });

  it("refuse une image trop volumineuse", async () => {
    const { h } = await setup({ VISION_MAX_IMAGE_MB: "1" });
    const big = Buffer.concat([TEST_IMAGE_BYTES, Buffer.alloc(2 * 1024 * 1024, 0)]).toString("base64");
    const result = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_base64: big, mime_type: "image/png", question: "q" }
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("IMAGE_TOO_LARGE");
  });

  it("rejette un argument inconnu (schema strict)", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png", question: "q", inconnu: true }
    });
    expect(result.isError).toBe(true);
  });

  it("propage l'erreur du fournisseur sans la cle", async () => {
    const { h } = await setup({}, { mode: "no-vision" });
    const result = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png", question: "q" }
    });
    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain("MODEL_NO_VISION");
    expect(text).not.toContain("sk-test-secret-value");
  });
});

describe("describe_image", () => {
  it("renvoie une description et une image_ref", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({
      name: "describe_image",
      arguments: { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png", language: "francais" }
    });
    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text).toMatch(/image_ref : vbi_/);
    expect(text).toContain("Description");
  });
});

describe("compare_images", () => {
  it("compare deux images", async () => {
    const { h, s } = await setup();
    const result = await h.client.callTool({
      name: "compare_images",
      arguments: {
        images: [
          { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png" },
          { image_path: h.imagePath }
        ],
        question: "Quelles differences vois-tu ?"
      }
    });
    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toContain("images comparees : 2");
    const body = s.lastRequest()?.body as { messages: Array<{ content: unknown[] }> };
    expect(body.messages[0]?.content).toHaveLength(3);
  });

  it("refuse une seule image", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({
      name: "compare_images",
      arguments: { images: [{ image_base64: TEST_IMAGE_BASE64, mime_type: "image/png" }], question: "q" }
    });
    expect(result.isError).toBe(true);
  });
});

describe("test_vision_connection", () => {
  it("envoie une vraie image et confirme la vision", async () => {
    const { h, s } = await setup();
    const result = await h.client.callTool({ name: "test_vision_connection", arguments: {} });
    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text).toContain("SUCCES");
    const body = s.lastRequest()?.body as { messages: Array<{ content: Array<{ type: string }> }> };
    expect(body.messages[0]?.content.some((part) => part.type === "image_url")).toBe(true);
  });

  it("signale un echec de modele sans vision", async () => {
    const { h } = await setup({}, { mode: "no-vision" });
    const result = await h.client.callTool({ name: "test_vision_connection", arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("ECHEC");
  });
});

describe("forget_image", () => {
  it("supprime l'image et rend la reference inutilisable", async () => {
    const { h } = await setup();
    const first = await h.client.callTool({
      name: "analyze_image",
      arguments: { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png", question: "q" }
    });
    const ref = /image_ref : (vbi_[0-9a-f]{32})/.exec(textOf(first))?.[1] as string;
    const forgotten = await h.client.callTool({ name: "forget_image", arguments: { image_ref: ref } });
    expect(forgotten.isError).toBeFalsy();
    expect(textOf(forgotten)).toContain("supprimee");

    const after = await h.client.callTool({ name: "analyze_image", arguments: { image_ref: ref, question: "q" } });
    expect(after.isError).toBe(true);
    expect(textOf(after)).toContain("IMAGE_REF_UNKNOWN");
  });

  it("confirme quand la reference est deja absente", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({
      name: "forget_image",
      arguments: { image_ref: "vbi_00000000000000000000000000000000" }
    });
    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toMatch(/deja absente/i);
  });
});

describe("get_vision_status", () => {
  it("affiche l'etat sans la cle", async () => {
    const { h } = await setup();
    const result = await h.client.callTool({ name: "get_vision_status", arguments: {} });
    expect(result.isError).toBeFalsy();
    const text = textOf(result);
    expect(text).toContain("fake-vision-model");
    expect(text).toContain("presente (valeur masquee)");
    expect(text).not.toContain("sk-test-secret-value");
  });
});

describe("Expiration du cache", () => {
  it("une image_ref expire apres le TTL", async () => {
    let clock = 1_000_000;
    server = await startFakeVisionServer({ mode: "ok", answer: "rouge" });
    harness = await createHarness({
      apiBaseUrl: server.baseUrl,
      cacheTtlMs: 10_000,
      now: () => clock
    });
    const first = await harness.client.callTool({
      name: "analyze_image",
      arguments: { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png", question: "q" }
    });
    const ref = /image_ref : (vbi_[0-9a-f]{32})/.exec(textOf(first))?.[1] as string;
    clock += 20_000;
    const after = await harness.client.callTool({
      name: "analyze_image",
      arguments: { image_ref: ref, question: "q" }
    });
    expect(after.isError).toBe(true);
    expect(textOf(after)).toContain("IMAGE_REF_UNKNOWN");
  });
});

describe("Configuration absente", () => {
  it("get_vision_status explique le probleme, analyze_image echoue proprement", async () => {
    harness = await createHarness({ apiBaseUrl: "http://127.0.0.1:1" });
    // Force une configuration vide en remplacant les variables par des valeurs absentes.
    const { VisionRuntime } = await import("../src/tools/runtime.js");
    const { buildServer } = await import("../src/server.js");
    const empty = new VisionRuntime({
      config: { env: {}, configPath: "/inexistant/env", fileExists: () => false }
    });
    const isolated = buildServer(empty);
    const { InMemoryTransport, Client } = await import("@modelcontextprotocol/client");
    const [ct, st] = InMemoryTransport.createLinkedPair();
    await isolated.connect(st);
    const client = new Client({ name: "vide", version: "1.0.0" });
    await client.connect(ct);
    try {
      const status = await client.callTool({ name: "get_vision_status", arguments: {} });
      expect(textOf(status)).toContain("NON configure");
      const analysis = await client.callTool({
        name: "analyze_image",
        arguments: { image_base64: TEST_IMAGE_BASE64, mime_type: "image/png", question: "q" }
      });
      expect(analysis.isError).toBe(true);
      expect(textOf(analysis)).toContain("CONFIG_INVALID");
    } finally {
      await client.close();
      await isolated.close();
    }
  });
});

describe("Fichier image de test", () => {
  it("est bien un PNG valide", async () => {
    const { sniffImageMime } = await import("../src/images/validate-image.js");
    expect(sniffImageMime(TEST_IMAGE_BYTES)).toBe("image/png");
  });

  it("peut etre ecrit et relu", async () => {
    const { readFile } = await import("node:fs/promises");
    const root = await import("./helpers/harness.js").then((m) => m.makeTempRoot());
    const file = path.join(root, "x.png");
    await writeTestPng(file);
    expect((await readFile(file)).equals(TEST_IMAGE_BYTES)).toBe(true);
  });
});
