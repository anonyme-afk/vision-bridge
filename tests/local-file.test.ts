import { mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readLocalImage } from "../src/images/local-file.js";
import { checkMimeConsistency, sniffImageMime } from "../src/images/validate-image.js";
import { TEST_IMAGE_BYTES } from "../src/images/test-image.js";
import { makeTempRoot } from "./helpers/harness.js";

async function setup() {
  const root = await makeTempRoot();
  const allowed = path.join(root, "allowed");
  const secret = path.join(root, "secret");
  await mkdir(allowed, { recursive: true });
  await mkdir(secret, { recursive: true });
  const allowedFile = path.join(allowed, "ok.png");
  const secretFile = path.join(secret, "ok.png");
  await writeFile(allowedFile, TEST_IMAGE_BYTES);
  await writeFile(secretFile, TEST_IMAGE_BYTES);
  return { root, allowed, secret, allowedFile, secretFile };
}

describe("readLocalImage", () => {
  it("lit un fichier dans un dossier autorise", async () => {
    const { allowed, allowedFile } = await setup();
    const result = await readLocalImage(allowedFile, { allowedDirs: [allowed], maxBytes: 1024 * 1024 });
    expect(result.data.equals(TEST_IMAGE_BYTES)).toBe(true);
  });

  it("refuse un fichier hors des dossiers autorises", async () => {
    const { allowed, secretFile } = await setup();
    await expect(readLocalImage(secretFile, { allowedDirs: [allowed], maxBytes: 1024 * 1024 })).rejects.toThrow(
      /autorises/i
    );
  });

  it("refuse une traversee de repertoire via ..", async () => {
    const { allowed, allowedFile } = await setup();
    // Concatenation brute : path.join normaliserait le ".." avant l'appel.
    const separator = path.sep;
    const traversal = `${allowed}${separator}..${separator}secret${separator}ok.png`;
    expect(traversal).toContain("..");
    await expect(readLocalImage(traversal, { allowedDirs: [allowed], maxBytes: 1024 * 1024 })).rejects.toThrow(
      /autorises/i
    );
    // Le fichier autorise reste accessible
    await expect(readLocalImage(allowedFile, { allowedDirs: [allowed], maxBytes: 1024 * 1024 })).resolves.toBeDefined();
  });

  it("refuse un prefixe de dossier trompeur", async () => {
    const root = await makeTempRoot();
    const allowed = path.join(root, "public");
    const sibling = path.join(root, "public-secrets");
    await mkdir(allowed, { recursive: true });
    await mkdir(sibling, { recursive: true });
    const file = path.join(sibling, "ok.png");
    await writeFile(file, TEST_IMAGE_BYTES);
    await expect(readLocalImage(file, { allowedDirs: [allowed], maxBytes: 1024 * 1024 })).rejects.toThrow(
      /autorises/i
    );
  });

  it("refuse un chemin relatif", async () => {
    const { allowed } = await setup();
    await expect(readLocalImage("ok.png", { allowedDirs: [allowed], maxBytes: 1024 * 1024 })).rejects.toThrow(
      /absolu/i
    );
  });

  it("refuse quand aucun dossier n'est autorise", async () => {
    const { allowedFile } = await setup();
    await expect(readLocalImage(allowedFile, { allowedDirs: [], maxBytes: 1024 * 1024 })).rejects.toThrow(
      /desactives/i
    );
  });

  it("refuse un fichier trop gros", async () => {
    const { allowed, allowedFile } = await setup();
    await expect(readLocalImage(allowedFile, { allowedDirs: [allowed], maxBytes: 10 })).rejects.toThrow(/limite/i);
  });

  it("refuse un lien symbolique qui sort du dossier autorise", async () => {
    const { allowed, secretFile } = await setup();
    const link = path.join(allowed, "lien.png");
    try {
      await symlink(secretFile, link, "file");
    } catch {
      // Windows sans privilege de developpeur : ce cas ne peut pas etre teste ici.
      return;
    }
    await expect(readLocalImage(link, { allowedDirs: [allowed], maxBytes: 1024 * 1024 })).rejects.toThrow(
      /autorises/i
    );
  });
});

describe("validate-image", () => {
  it("detecte le PNG a partir du contenu", () => {
    expect(sniffImageMime(TEST_IMAGE_BYTES)).toBe("image/png");
  });

  it("detecte le JPEG", () => {
    expect(sniffImageMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]))).toBe("image/jpeg");
  });

  it("detecte le WebP", () => {
    const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP")]);
    expect(sniffImageMime(webp)).toBe("image/webp");
  });

  it("refuse un GIF avec un message explicite", () => {
    const gif = Buffer.from("GIF89a-------------", "ascii");
    expect(sniffImageMime(gif)).toBeNull();
    const guard = checkMimeConsistency(gif, undefined);
    expect(guard?.error).toMatch(/GIF/i);
  });

  it("refuse un HEIC avec un message explicite", () => {
    const heic = Buffer.concat([Buffer.alloc(4), Buffer.from("ftypheic", "ascii"), Buffer.alloc(8)]);
    const guard = checkMimeConsistency(heic, undefined);
    expect(guard?.error).toMatch(/HEIC/i);
  });

  it("refuse un SVG", () => {
    const svg = Buffer.from('<?xml version="1.0"?><svg></svg>', "utf8");
    expect(checkMimeConsistency(svg, undefined)?.error).toMatch(/SVG/i);
  });

  it("signale un mime_type incoherent avec le contenu", () => {
    const guard = checkMimeConsistency(TEST_IMAGE_BYTES, "image/jpeg");
    expect(guard?.error).toMatch(/declare/i);
  });
});
