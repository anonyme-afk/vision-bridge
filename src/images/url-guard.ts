/**
 * Protection SSRF pour les URL fournies a analyze_image.
 *
 * Regles appliquees a chaque hop (URL initiale ET chaque redirection) :
 *  - schema http/https uniquement ;
 *  - pas d'identifiants dans l'URL ;
 *  - resolution DNS effectuee nous-memes, et TOUTES les adresses resultantes
 *    doivent etre publiques ;
 *  - adresses bloquees : loopback, privees, link-local, CGNAT, multicast,
 *    reserved, et points de terminaison de metadonnees cloud connu ;
 *  - redirections suivies manuellement, plafonnees, avec re-validation.
 */

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { DEFAULTS } from "../constants.js";
import { VisionError } from "../errors.js";

export type DnsLookup = (hostname: string) => Promise<Array<{ address: string; family: number }>>;

const defaultLookup: DnsLookup = async (hostname) => {
  const results = await lookup(hostname, { all: true, verbatim: true });
  return results.map((entry) => ({ address: entry.address, family: entry.family }));
};

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data"
]);

function ipv4ToNumber(address: string): number | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
}

function inRange(value: number, base: string, prefixBits: number): boolean {
  const baseValue = ipv4ToNumber(base);
  if (baseValue === null) return false;
  const mask = prefixBits === 0 ? 0 : (0xffffffff << (32 - prefixBits)) >>> 0;
  return (value & mask) === (baseValue & mask);
}

const BLOCKED_IPV4_RANGES: Array<[string, number]> = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4]
];

export function isBlockedIpv4(address: string): boolean {
  const value = ipv4ToNumber(address);
  if (value === null) return false;
  return BLOCKED_IPV4_RANGES.some(([base, bits]) => inRange(value, base, bits));
}

function expandIpv6(address: string): number[] | null {
  const zoneIndex = address.indexOf("%");
  const plain = (zoneIndex >= 0 ? address.slice(0, zoneIndex) : address).toLowerCase();
  if (plain === "::") return new Array(8).fill(0);
  if (plain === "::1") return [0, 0, 0, 0, 0, 0, 0, 1];

  let head = plain;
  let tail = "";
  const doubleColon = plain.indexOf("::");
  if (doubleColon >= 0) {
    head = plain.slice(0, doubleColon);
    tail = plain.slice(doubleColon + 2);
  }
  const parseGroups = (segment: string): number[] | null => {
    if (!segment) return [];
    const groups: number[] = [];
    for (const part of segment.split(":")) {
      if (part.includes(".")) {
        const v4 = ipv4ToNumber(part);
        if (v4 === null) return null;
        groups.push((v4 >>> 16) & 0xffff, v4 & 0xffff);
        continue;
      }
      if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
      groups.push(parseInt(part, 16));
    }
    return groups;
  };

  const headGroups = parseGroups(head);
  const tailGroups = parseGroups(tail);
  if (!headGroups || !tailGroups) return null;
  const missing = 8 - headGroups.length - tailGroups.length;
  if (doubleColon >= 0 && missing < 0) return null;
  const middle = doubleColon >= 0 ? new Array(Math.max(0, missing)).fill(0) : [];
  const groups = [...headGroups, ...middle, ...tailGroups];
  return groups.length === 8 ? groups : null;
}

/** Toutes les plages IPv6 non routables publiquement sont bloquees. */
export function isBlockedIpv6(address: string): boolean {
  const groups = expandIpv6(address);
  if (!groups) return false;

  const isUnspecified = groups.every((group) => group === 0);
  const isLoopback = groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1;
  const isLinkLocal = (groups[0]! & 0xffc0) === 0xfe80;
  const isUniqueLocal = (groups[0]! & 0xfe00) === 0xfc00;
  const isMulticast = (groups[0]! & 0xff00) === 0xff00;
  const isDocumentation = groups[0] === 0x2001 && groups[1] === 0x0db8;

  // IPv4 mappee (::ffff:a.b.c.d) ou IPv4 compatible (::a.b.c.d)
  const isMapped = groups.slice(0, 5).every((group) => group === 0) && (groups[5] === 0xffff || groups[5] === 0);
  if (isMapped) {
    const octets = [
      (groups[6]! >> 8) & 0xff,
      groups[6]! & 0xff,
      (groups[7]! >> 8) & 0xff,
      groups[7]! & 0xff
    ];
    return isBlockedIpv4(octets.join("."));
  }

  // NAT64 (64:ff9b::/96) : encapsule une IPv4
  if (groups[0] === 0x0064 && groups[1] === 0xff9b) {
    const octets = [
      (groups[6]! >> 8) & 0xff,
      groups[6]! & 0xff,
      (groups[7]! >> 8) & 0xff,
      groups[7]! & 0xff
    ];
    return isBlockedIpv4(octets.join("."));
  }

  return isUnspecified || isLoopback || isLinkLocal || isUniqueLocal || isMulticast || isDocumentation;
}

export function isBlockedAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return isBlockedIpv4(address);
  if (family === 6) return isBlockedIpv6(address);
  return true;
}

export interface UrlGuardOptions {
  allowPrivate?: boolean;
  lookup?: DnsLookup;
}

/** Verifie l'URL et la resolution DNS avant tout telechargement. */
export async function assertUrlIsSafe(rawUrl: string, options: UrlGuardOptions = {}): Promise<URL> {
  if (rawUrl.length > DEFAULTS.maxUrlLength) {
    throw new VisionError(
      "IMAGE_SOURCE_INVALID",
      `URL trop longue (${rawUrl.length} caracteres, maximum ${DEFAULTS.maxUrlLength}).`
    );
  }

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new VisionError("IMAGE_SOURCE_INVALID", "image_url n'est pas une URL valide.");
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new VisionError(
      "IMAGE_SOURCE_INVALID",
      `Seules les URL http et https sont acceptees (recu : ${url.protocol}).`
    );
  }
  if (url.username || url.password) {
    throw new VisionError("IMAGE_SOURCE_INVALID", "Les URL contenant des identifiants sont refusees.");
  }

  const hostname = url.hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!hostname) {
    throw new VisionError("IMAGE_SOURCE_INVALID", "URL sans nom d'hote.");
  }
  if (options.allowPrivate) return url;

  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith(".localhost") || hostname.endsWith(".internal")) {
    throw new VisionError(
      "IMAGE_SOURCE_INVALID",
      `L'hote "${hostname}" est refuse (adresse locale ou interne).`,
      "Utilisez une URL publique, ou activez VISION_ALLOW_PRIVATE_URLS pour un test local."
    );
  }

  if (isIP(hostname) && isBlockedAddress(hostname)) {
    throw new VisionError(
      "IMAGE_SOURCE_INVALID",
      `L'adresse IP ${hostname} est privee ou reservee : telechargement refuse (protection SSRF).`
    );
  }

  if (!isIP(hostname)) {
    let addresses: Array<{ address: string; family: number }>;
    try {
      addresses = await (options.lookup ?? defaultLookup)(hostname);
    } catch {
      throw new VisionError(
        "IMAGE_UNREACHABLE",
        `Impossible de resoudre le nom d'hote "${hostname}".`,
        "Verifiez l'URL de l'image et la connexion reseau."
      );
    }
    if (addresses.length === 0) {
      throw new VisionError("IMAGE_UNREACHABLE", `Aucune adresse resolue pour "${hostname}".`);
    }
    for (const entry of addresses) {
      if (isBlockedAddress(entry.address)) {
        throw new VisionError(
          "IMAGE_SOURCE_INVALID",
          `Le nom "${hostname}" correspond a l'adresse ${entry.address}, privee ou reservee : refus (protection SSRF).`
        );
      }
    }
  }

  return url;
}

export interface FetchImageOptions {
  maxBytes: number;
  timeoutMs: number;
  allowPrivate?: boolean;
  maxRedirects?: number;
  lookup?: DnsLookup;
  /** Injectable pour les tests. */
  fetchImpl?: typeof fetch;
}

export interface FetchedImage {
  data: Buffer;
  contentType: string | null;
  finalUrl: string;
}

/** Telecharge une image distante avec garde-fous (taille, duree, redirections). */
export async function fetchImageFromUrl(rawUrl: string, options: FetchImageOptions): Promise<FetchedImage> {
  const doFetch = options.fetchImpl ?? fetch;
  const maxRedirects = options.maxRedirects ?? DEFAULTS.maxRedirects;
  const deadline = Date.now() + options.timeoutMs;

  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const safeUrl = await assertUrlIsSafe(currentUrl, {
      allowPrivate: options.allowPrivate ?? false,
      ...(options.lookup ? { lookup: options.lookup } : {})
    });

    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw new VisionError("TIMEOUT", `Le telechargement de l'image a depasse ${options.timeoutMs} ms.`);
    }

    let response: Response;
    try {
      response = await doFetch(safeUrl, {
        method: "GET",
        redirect: "manual",
        headers: { Accept: "image/png,image/jpeg,image/webp;q=0.9,*/*;q=0.1", "User-Agent": "vision-bridge/1.0" },
        signal: AbortSignal.timeout(remaining)
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError")) {
        throw new VisionError("TIMEOUT", `Le serveur d'images n'a pas repondu en ${options.timeoutMs} ms.`);
      }
      throw new VisionError(
        "IMAGE_UNREACHABLE",
        `Impossible de telecharger l'image depuis ${safeUrl.host} : ${error instanceof Error ? error.message : "erreur reseau"}.`
      );
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel().catch(() => undefined);
      if (!location) {
        throw new VisionError("IMAGE_UNREACHABLE", "Redirection sans en-tete Location.");
      }
      if (hop === maxRedirects) {
        throw new VisionError(
          "IMAGE_UNREACHABLE",
          `Trop de redirections (maximum ${maxRedirects}).`,
          "Donnez directement l'URL finale de l'image."
        );
      }
      currentUrl = new URL(location, safeUrl).toString();
      continue;
    }

    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new VisionError(
        "IMAGE_UNREACHABLE",
        `L'URL de l'image a repondu HTTP ${response.status}.`,
        response.status === 404 ? "L'image n'existe pas a cette adresse." : "Verifiez que l'URL pointe vers une image publique."
      );
    }

    const declaredLength = Number(response.headers.get("content-length") ?? "0");
    if (Number.isFinite(declaredLength) && declaredLength > options.maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new VisionError(
        "IMAGE_TOO_LARGE",
        `L'image annoncee fait ${Math.round(declaredLength / 1024)} Ko, au-dela de la limite de ${Math.round(
          options.maxBytes / 1024
        )} Ko.`
      );
    }

    const data = await readBodyWithLimit(response, options.maxBytes, deadline);
    return {
      data,
      contentType: response.headers.get("content-type"),
      finalUrl: safeUrl.toString()
    };
  }

  throw new VisionError("IMAGE_UNREACHABLE", "Echec du telechargement de l'image.");
}

async function readBodyWithLimit(response: Response, maxBytes: number, deadline: number): Promise<Buffer> {
  if (!response.body) {
    throw new VisionError("IMAGE_UNREACHABLE", "Reponse vide : aucun contenu d'image recu.");
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      if (Date.now() > deadline) {
        throw new VisionError("TIMEOUT", "Le telechargement de l'image a depasse la duree maximale.");
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        throw new VisionError(
          "IMAGE_TOO_LARGE",
          `L'image depasse la taille maximale de ${Math.round(maxBytes / 1024)} Ko.`
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)), total);
}
