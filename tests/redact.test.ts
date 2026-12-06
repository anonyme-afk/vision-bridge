import { describe, expect, it } from "vitest";
import { redactSecret, sanitizeProviderMessage, sanitizeUrlForDisplay } from "../src/util/redact.js";

describe("redactSecret", () => {
  it("masque la cle exacte", () => {
    expect(redactSecret("token=sk-abc123456789 invalide", "sk-abc123456789")).toBe(
      "token=[REDACTED] invalide"
    );
  });

  it("masque les parametres sensibles d'une URL", () => {
    expect(redactSecret("https://x.test/a?api_key=SECRET&b=1")).toBe("https://x.test/a?api_key=[REDACTED]&b=1");
  });

  it("ignore une cle trop courte pour etre significative", () => {
    expect(redactSecret("abc", "a")).toBe("abc");
  });
});

describe("sanitizeUrlForDisplay", () => {
  it("retire parametres, fragment et identifiants", () => {
    expect(sanitizeUrlForDisplay("https://user:pw@api.example.com/v1/chat?key=1#x")).toBe(
      "https://[identifiants-masques]@api.example.com/v1/chat"
    );
  });
});

describe("sanitizeProviderMessage", () => {
  it("aplatit et borne le message", () => {
    const message = sanitizeProviderMessage("a\n\n b   c ".repeat(200), "zzzz", 50);
    expect(message.length).toBeLessThanOrEqual(51);
    expect(message).not.toContain("\n\n");
  });
});
