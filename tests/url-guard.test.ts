import { describe, expect, it } from "vitest";
import {
  assertUrlIsSafe,
  fetchImageFromUrl,
  isBlockedAddress,
  isBlockedIpv4,
  isBlockedIpv6
} from "../src/images/url-guard.js";
import { VisionError } from "../src/errors.js";

const publicLookup = async () => [{ address: "93.184.216.34", family: 4 }];
const privateLookup = async () => [{ address: "10.0.0.7", family: 4 }];
const mixedLookup = async () => [
  { address: "93.184.216.34", family: 4 },
  { address: "127.0.0.1", family: 4 }
];

describe("isBlockedIpv4", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.10",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1"
  ])("bloque %s", (ip) => {
    expect(isBlockedIpv4(ip)).toBe(true);
  });

  it.each(["8.8.8.8", "1.1.1.1", "93.184.216.34"])("autorise %s", (ip) => {
    expect(isBlockedIpv4(ip)).toBe(false);
  });
});

describe("isBlockedIpv6", () => {
  it.each(["::1", "::", "fe80::1", "fc00::1", "fd12:3456::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"])(
    "bloque %s",
    (ip) => {
      expect(isBlockedIpv6(ip)).toBe(true);
    }
  );

  it.each(["2001:4860:4860::8888", "2606:4700:4700::1111"])("autorise %s", (ip) => {
    expect(isBlockedIpv6(ip)).toBe(false);
  });
});

describe("isBlockedAddress", () => {
  it("bloque une valeur qui n'est pas une IP", () => {
    expect(isBlockedAddress("pas-une-ip")).toBe(true);
  });
});

describe("assertUrlIsSafe", () => {
  it("refuse localhost", async () => {
    await expect(assertUrlIsSafe("http://localhost/img.png")).rejects.toBeInstanceOf(VisionError);
  });

  it("refuse une IP privee litterale", async () => {
    await expect(assertUrlIsSafe("http://192.168.1.5/img.png")).rejects.toThrow(/privee|reservee/i);
  });

  it("refuse l'adresse de metadonnees cloud", async () => {
    await expect(assertUrlIsSafe("http://169.254.169.254/latest/meta-data")).rejects.toThrow(/privee|reservee/i);
  });

  it("refuse un nom qui resout vers une adresse privee", async () => {
    await expect(assertUrlIsSafe("https://interne.example.com/a.png", { lookup: privateLookup })).rejects.toThrow(
      /SSRF|privee/i
    );
  });

  it("refuse si une seule adresse resolue est privee", async () => {
    await expect(assertUrlIsSafe("https://mixte.example.com/a.png", { lookup: mixedLookup })).rejects.toThrow(
      /SSRF|privee/i
    );
  });

  it("accepte une URL publique", async () => {
    await expect(assertUrlIsSafe("https://exemple-public.com/a.png", { lookup: publicLookup })).resolves.toBeInstanceOf(
      URL
    );
  });

  it("autorise les URL privees uniquement avec l'option explicite", async () => {
    await expect(assertUrlIsSafe("http://127.0.0.1:8080/a.png", { allowPrivate: true })).resolves.toBeInstanceOf(URL);
  });

  it("refuse les schemas non http", async () => {
    await expect(assertUrlIsSafe("file:///etc/passwd")).rejects.toThrow(/http/i);
  });
});

describe("fetchImageFromUrl", () => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAF0lEQVR4nGP4z8BAEiJN9aiGUQ1DSgMAkPn/Afnh+ngAAAAASUVORK5CYII=",
    "base64"
  );

  it("telecharge une image publique", async () => {
    const fetchImpl = (async () =>
      new Response(png, { status: 200, headers: { "content-type": "image/png" } })) as unknown as typeof fetch;
    const result = await fetchImageFromUrl("https://exemple-public.com/a.png", {
      maxBytes: 1024 * 1024,
      timeoutMs: 2000,
      lookup: publicLookup,
      fetchImpl
    });
    expect(result.data.equals(png)).toBe(true);
    expect(result.contentType).toBe("image/png");
  });

  it("revalide chaque redirection et bloque une redirection privee", async () => {
    const fetchImpl = (async () =>
      new Response(null, { status: 302, headers: { location: "http://127.0.0.1/secret.png" } })) as unknown as typeof fetch;
    await expect(
      fetchImageFromUrl("https://exemple-public.com/a.png", {
        maxBytes: 1024 * 1024,
        timeoutMs: 2000,
        lookup: publicLookup,
        fetchImpl
      })
    ).rejects.toThrow(/privee|reservee|SSRF/i);
  });

  it("borne le nombre de redirections", async () => {
    const fetchImpl = (async () =>
      new Response(null, { status: 302, headers: { location: "https://exemple-public.com/again.png" } })) as unknown as typeof fetch;
    await expect(
      fetchImageFromUrl("https://exemple-public.com/a.png", {
        maxBytes: 1024 * 1024,
        timeoutMs: 2000,
        lookup: publicLookup,
        fetchImpl,
        maxRedirects: 2
      })
    ).rejects.toThrow(/redirections/i);
  });

  it("refuse une image trop volumineuse", async () => {
    const fetchImpl = (async () =>
      new Response(Buffer.alloc(5000, 1), { status: 200, headers: { "content-type": "image/png" } })) as unknown as typeof fetch;
    await expect(
      fetchImageFromUrl("https://exemple-public.com/a.png", {
        maxBytes: 1000,
        timeoutMs: 2000,
        lookup: publicLookup,
        fetchImpl
      })
    ).rejects.toThrow(/taille maximale|trop/i);
  });

  it("signale une erreur HTTP", async () => {
    const fetchImpl = (async () => new Response("nope", { status: 404 })) as unknown as typeof fetch;
    await expect(
      fetchImageFromUrl("https://exemple-public.com/a.png", {
        maxBytes: 1024 * 1024,
        timeoutMs: 2000,
        lookup: publicLookup,
        fetchImpl
      })
    ).rejects.toThrow(/404/);
  });
});
