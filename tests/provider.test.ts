import { afterEach, describe, expect, it } from "vitest";
import type { VisionConfig } from "../src/config/validate-config.js";
import { VisionError } from "../src/errors.js";
import { createOpenAiCompatibleProvider } from "../src/providers/openai-compatible.js";
import { createProvider } from "../src/providers/index.js";
import { TEST_IMAGE_BYTES } from "../src/images/test-image.js";
import { startFakeVisionServer, type FakeVisionServer } from "./helpers/fake-vision-server.js";

let server: FakeVisionServer | null = null;

afterEach(async () => {
  if (server) await server.close();
  server = null;
});

function makeConfig(overrides: Partial<VisionConfig> = {}): VisionConfig {
  return {
    baseUrl: "https://api.example.com/v1",
    endpointUrl: "https://api.example.com/v1/chat/completions",
    apiKey: "sk-test-secret-value",
    model: "fake-vision-model",
    apiFormat: "openai-compatible",
    apiPath: "/chat/completions",
    timeoutMs: 5000,
    maxImageBytes: 10 * 1024 * 1024,
    allowedLocalDirs: [],
    maxTokensParam: "max_tokens",
    maxOutputTokens: 1500,
    maxOutputTokensCap: 4000,
    defaultDetail: "auto",
    cacheTtlMs: 1_800_000,
    cacheMaxItems: 20,
    cacheMaxBytes: 200 * 1024 * 1024,
    maxImages: 4,
    allowPrivateUrls: false,
    ...overrides
  };
}

function configFor(fake: FakeVisionServer, overrides: Partial<VisionConfig> = {}): VisionConfig {
  return makeConfig({
    baseUrl: `${fake.baseUrl}/v1`,
    endpointUrl: `${fake.baseUrl}/v1/chat/completions`,
    timeoutMs: 3000,
    ...overrides
  });
}

describe("Fournisseur OpenAI-compatible", () => {
  it("envoie texte et image dans le meme message, avec la cle en en-tete", async () => {
    server = await startFakeVisionServer({ answer: "rouge" });
    const provider = createOpenAiCompatibleProvider(configFor(server));
    const result = await provider.analyze({
      question: "Quelle est la couleur ?",
      images: [{ mimeType: "image/png", data: TEST_IMAGE_BYTES }],
      detail: "high",
      maxOutputTokens: 64
    });

    expect(result.text).toBe("rouge");
    const request = server.lastRequest();
    expect(request?.authorization).toBe("Bearer sk-test-secret-value");
    expect(request?.contentType).toContain("application/json");
    expect(request?.path).toBe("/v1/chat/completions");

    const body = request?.body as {
      model: string;
      messages: Array<{ role: string; content: Array<Record<string, unknown>> }>;
      max_tokens: number;
    };
    expect(body.model).toBe("fake-vision-model");
    expect(body.max_tokens).toBe(64);
    expect(body.messages[0]?.role).toBe("user");
    expect(body.messages[0]?.content[0]).toMatchObject({ type: "text" });
    const imagePart = body.messages[0]?.content[1] as { type: string; image_url: { url: string; detail: string } };
    expect(imagePart.type).toBe("image_url");
    expect(imagePart.image_url.url.startsWith("data:image/png;base64,")).toBe(true);
    expect(imagePart.image_url.detail).toBe("high");
  });

  it("accepte plusieurs images", async () => {
    server = await startFakeVisionServer();
    const provider = createOpenAiCompatibleProvider(configFor(server));
    await provider.analyze({
      question: "Compare",
      images: [
        { mimeType: "image/png", data: TEST_IMAGE_BYTES },
        { mimeType: "image/png", data: TEST_IMAGE_BYTES }
      ],
      detail: "auto",
      maxOutputTokens: 100
    });
    const body = server.lastRequest()?.body as { messages: Array<{ content: unknown[] }> };
    expect(body.messages[0]?.content).toHaveLength(3);
  });

  it("utilise max_completion_tokens quand configure", async () => {
    server = await startFakeVisionServer();
    const provider = createOpenAiCompatibleProvider(configFor(server, { maxTokensParam: "max_completion_tokens" }));
    await provider.analyze({
      question: "q",
      images: [{ mimeType: "image/png", data: TEST_IMAGE_BYTES }],
      detail: "low",
      maxOutputTokens: 10
    });
    const body = server.lastRequest()?.body as Record<string, unknown>;
    expect(body.max_completion_tokens).toBe(10);
    expect(body.max_tokens).toBeUndefined();
  });

  it("plafonne la limite de sortie", async () => {
    server = await startFakeVisionServer();
    const provider = createOpenAiCompatibleProvider(configFor(server, { maxOutputTokensCap: 50 }));
    await provider.analyze({
      question: "q",
      images: [{ mimeType: "image/png", data: TEST_IMAGE_BYTES }],
      detail: "auto",
      maxOutputTokens: 9999
    });
    expect((server.lastRequest()?.body as { max_tokens: number }).max_tokens).toBe(50);
  });

  it("traduit 401 en UNAUTHORIZED sans fuiter la cle", async () => {
    server = await startFakeVisionServer({ mode: "unauthorized" });
    const provider = createOpenAiCompatibleProvider(configFor(server));
    const error = await provider
      .analyze({ question: "q", images: [{ mimeType: "image/png", data: TEST_IMAGE_BYTES }], detail: "auto", maxOutputTokens: 10 })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(VisionError);
    expect((error as VisionError).code).toBe("UNAUTHORIZED");
    expect((error as Error).message).not.toContain("sk-test-secret-value");
  });

  it("traduit 404 en NOT_FOUND", async () => {
    server = await startFakeVisionServer({ mode: "not-found" });
    const provider = createOpenAiCompatibleProvider(configFor(server));
    const error = await provider
      .analyze({ question: "q", images: [{ mimeType: "image/png", data: TEST_IMAGE_BYTES }], detail: "auto", maxOutputTokens: 10 })
      .catch((e: unknown) => e);
    expect((error as VisionError).code).toBe("NOT_FOUND");
  });

  it("traduit 429 en RATE_LIMIT", async () => {
    server = await startFakeVisionServer({ mode: "rate-limit" });
    const provider = createOpenAiCompatibleProvider(configFor(server));
    const error = await provider
      .analyze({ question: "q", images: [{ mimeType: "image/png", data: TEST_IMAGE_BYTES }], detail: "auto", maxOutputTokens: 10 })
      .catch((e: unknown) => e);
    expect((error as VisionError).code).toBe("RATE_LIMIT");
  });

  it("detecte un modele sans capacite vision (HTTP 400 explicite)", async () => {
    server = await startFakeVisionServer({ mode: "no-vision" });
    const provider = createOpenAiCompatibleProvider(configFor(server));
    const error = await provider
      .analyze({ question: "q", images: [{ mimeType: "image/png", data: TEST_IMAGE_BYTES }], detail: "auto", maxOutputTokens: 10 })
      .catch((e: unknown) => e);
    expect((error as VisionError).code).toBe("MODEL_NO_VISION");
  });

  it("signale un endpoint non JSON", async () => {
    server = await startFakeVisionServer({ mode: "non-json" });
    const provider = createOpenAiCompatibleProvider(configFor(server));
    const error = await provider
      .analyze({ question: "q", images: [{ mimeType: "image/png", data: TEST_IMAGE_BYTES }], detail: "auto", maxOutputTokens: 10 })
      .catch((e: unknown) => e);
    expect((error as VisionError).code).toBe("ENDPOINT_INVALID");
  });

  it("signale une reponse vide", async () => {
    server = await startFakeVisionServer({ mode: "empty" });
    const provider = createOpenAiCompatibleProvider(configFor(server));
    const error = await provider
      .analyze({ question: "q", images: [{ mimeType: "image/png", data: TEST_IMAGE_BYTES }], detail: "auto", maxOutputTokens: 10 })
      .catch((e: unknown) => e);
    expect((error as VisionError).code).toBe("UPSTREAM_ERROR");
  });

  it("respecte le delai maximal", async () => {
    server = await startFakeVisionServer({ mode: "hang" });
    const provider = createOpenAiCompatibleProvider(configFor(server, { timeoutMs: 150 }));
    const started = Date.now();
    const error = await provider
      .analyze({ question: "q", images: [{ mimeType: "image/png", data: TEST_IMAGE_BYTES }], detail: "auto", maxOutputTokens: 10 })
      .catch((e: unknown) => e);
    expect((error as VisionError).code).toBe("TIMEOUT");
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it("signale un hote injoignable", async () => {
    const provider = createOpenAiCompatibleProvider({
      ...makeConfig(),
      baseUrl: "http://127.0.0.1:1",
      endpointUrl: "http://127.0.0.1:1/v1/chat/completions",
      timeoutMs: 1500
    });
    const error = await provider
      .analyze({ question: "q", images: [{ mimeType: "image/png", data: TEST_IMAGE_BYTES }], detail: "auto", maxOutputTokens: 10 })
      .catch((e: unknown) => e);
    expect((error as VisionError).code).toBe("UPSTREAM_UNAVAILABLE");
  });
});

describe("Registre des fournisseurs", () => {
  it("cree l'adaptateur openai-compatible", () => {
    expect(createProvider(makeConfig()).id).toBe("openai-compatible");
  });
});
