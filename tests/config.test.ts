import { describe, expect, it } from "vitest";
import { buildEndpointUrl, describeConfigSafely, inspectConfig, validateBaseUrl } from "../src/config/validate-config.js";
import { loadRawConfig } from "../src/config/load-config.js";

const SECRET = "sk-super-secret-key-123456";

function raw(values: Record<string, string>) {
  return loadRawConfig({
    env: values,
    configPath: "/inexistant/vision-bridge.env",
    fileExists: () => false
  });
}

describe("buildEndpointUrl", () => {
  it("ajoute le chemin a une base sans slash final", () => {
    expect(buildEndpointUrl("https://api.example.com/v1", "/chat/completions")).toBe(
      "https://api.example.com/v1/chat/completions"
    );
  });

  it("supporte une base avec slash final", () => {
    expect(buildEndpointUrl("https://api.example.com/v1/", "/chat/completions")).toBe(
      "https://api.example.com/v1/chat/completions"
    );
  });

  it("ne duplique ni le chemin ni la version", () => {
    expect(buildEndpointUrl("https://api.example.com/v1", "/v1/chat/completions")).toBe(
      "https://api.example.com/v1/chat/completions"
    );
    expect(buildEndpointUrl("https://api.example.com/v1/chat/completions", "/chat/completions")).toBe(
      "https://api.example.com/v1/chat/completions"
    );
    expect(buildEndpointUrl("https://api.example.com/", "/chat/completions")).toBe(
      "https://api.example.com/chat/completions"
    );
  });

  it("ajoute le slash manquant au chemin", () => {
    expect(buildEndpointUrl("https://api.example.com/v1", "chat/completions")).toBe(
      "https://api.example.com/v1/chat/completions"
    );
  });

  it("ne produit jamais /v1/v1", () => {
    expect(buildEndpointUrl("https://api.example.com/v1", "/v1/chat/completions")).not.toContain("/v1/v1");
  });
});

describe("validateBaseUrl", () => {
  it("refuse les schemas non http", () => {
    expect(validateBaseUrl("ftp://example.com")).toHaveProperty("problem");
  });
  it("refuse les identifiants dans l'URL", () => {
    expect(validateBaseUrl("https://user:pass@example.com")).toHaveProperty("problem");
  });
  it("refuse les parametres de requete", () => {
    expect(validateBaseUrl("https://example.com?key=1")).toHaveProperty("problem");
  });
});

describe("loadRawConfig", () => {
  it("donne la priorite aux variables d'environnement", () => {
    const loaded = loadRawConfig({
      env: { VISION_MODEL: "modele-env" },
      configPath: "/tmp/x.env",
      fileExists: () => true,
      readFile: () => "VISION_MODEL=modele-fichier\nVISION_API_KEY=cle-fichier\n"
    });
    expect(loaded.values.VISION_MODEL).toBe("modele-env");
    expect(loaded.origins.VISION_MODEL).toBe("env");
    expect(loaded.values.VISION_API_KEY).toBe("cle-fichier");
    expect(loaded.origins.VISION_API_KEY).toBe("file");
  });

  it("ignore une variable d'environnement vide", () => {
    const loaded = loadRawConfig({
      env: { VISION_MODEL: "   " },
      configPath: "/tmp/x.env",
      fileExists: () => true,
      readFile: () => "VISION_MODEL=modele-fichier\n"
    });
    expect(loaded.values.VISION_MODEL).toBe("modele-fichier");
  });

  it("signale les valeurs manquantes", () => {
    const loaded = loadRawConfig({ env: {}, configPath: "/tmp/x.env", fileExists: () => false });
    expect(loaded.file.exists).toBe(false);
    expect(loaded.origins.VISION_API_KEY).toBe("missing");
  });
});

describe("inspectConfig", () => {
  it("liste les problemes quand rien n'est configure", () => {
    const inspection = inspectConfig(raw({}));
    expect(inspection.ok).toBe(false);
    expect(inspection.config).toBeNull();
    expect(inspection.problems.join(" ")).toContain("VISION_API_BASE_URL");
    expect(inspection.problems.join(" ")).toContain("VISION_API_KEY");
    expect(inspection.problems.join(" ")).toContain("VISION_MODEL");
  });

  it("accepte une configuration complete", () => {
    const inspection = inspectConfig(
      raw({
        VISION_API_BASE_URL: "https://api.example.com/v1/",
        VISION_API_KEY: SECRET,
        VISION_MODEL: "vision-1",
        VISION_MAX_IMAGE_MB: "4",
        VISION_TIMEOUT_MS: "30000"
      })
    );
    expect(inspection.ok).toBe(true);
    expect(inspection.config?.endpointUrl).toBe("https://api.example.com/v1/chat/completions");
    expect(inspection.config?.maxImageBytes).toBe(4 * 1024 * 1024);
    expect(inspection.config?.timeoutMs).toBe(30000);
  });

  it("rejette une valeur numerique invalide", () => {
    const inspection = inspectConfig(
      raw({
        VISION_API_BASE_URL: "https://api.example.com/v1",
        VISION_API_KEY: SECRET,
        VISION_MODEL: "vision-1",
        VISION_TIMEOUT_MS: "abc"
      })
    );
    expect(inspection.ok).toBe(false);
    expect(inspection.problems.join(" ")).toContain("VISION_TIMEOUT_MS");
  });

  it("rejette un format d'API non implemente", () => {
    const inspection = inspectConfig(
      raw({
        VISION_API_BASE_URL: "https://api.example.com/v1",
        VISION_API_KEY: SECRET,
        VISION_MODEL: "vision-1",
        VISION_API_FORMAT: "anthropic"
      })
    );
    expect(inspection.ok).toBe(false);
    expect(inspection.problems.join(" ")).toContain("openai-compatible");
  });

  it("ne revele jamais la cle dans le resume", () => {
    const inspection = inspectConfig(
      raw({
        VISION_API_BASE_URL: "https://api.example.com/v1?key=abc",
        VISION_API_KEY: SECRET,
        VISION_MODEL: "vision-1"
      })
    );
    const summary = JSON.stringify(describeConfigSafely(inspection));
    expect(summary).not.toContain(SECRET);
    expect(summary).not.toContain("abc");
  });
});
