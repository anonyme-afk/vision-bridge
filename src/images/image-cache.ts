/**
 * Cache d'images en memoire, adresse par image_ref.
 *
 * - Les octets ne sont jamais ecrits sur disque.
 * - Chaque entree expire apres `ttlMs` d'inactivite.
 * - Le cache est borne en nombre d'entrees et en octets totaux (LRU).
 * - Les references sont des identifiants aleatoires opaques, sans lien avec un
 *   chemin ou une URL.
 */

import { randomBytes } from "node:crypto";

export interface CachedImage {
  ref: string;
  mimeType: string;
  data: Buffer;
  bytes: number;
  createdAt: number;
  lastUsedAt: number;
  label: string;
}

export interface ImageCacheOptions {
  ttlMs: number;
  maxItems: number;
  maxBytes: number;
  now?: () => number;
}

export interface ImageCacheStats {
  items: number;
  bytes: number;
  maxItems: number;
  maxBytes: number;
  ttlMs: number;
}

export class ImageCache {
  private readonly entries = new Map<string, CachedImage>();
  private readonly ttlMs: number;
  private readonly maxItems: number;
  private readonly maxBytes: number;
  private readonly now: () => number;

  constructor(options: ImageCacheOptions) {
    this.ttlMs = options.ttlMs;
    this.maxItems = Math.max(1, options.maxItems);
    this.maxBytes = Math.max(1, options.maxBytes);
    this.now = options.now ?? (() => Date.now());
  }

  /** Cree une entree et renvoie la reference opaque. */
  put(mimeType: string, data: Buffer, label: string): CachedImage {
    this.prune();
    const ref = `vbi_${randomBytes(16).toString("hex")}`;
    const entry: CachedImage = {
      ref,
      mimeType,
      data,
      bytes: data.byteLength,
      createdAt: this.now(),
      lastUsedAt: this.now(),
      label
    };
    this.entries.set(ref, entry);
    this.enforceLimits(ref);
    return entry;
  }

  get(ref: string): CachedImage | null {
    this.prune();
    const entry = this.entries.get(ref);
    if (!entry) return null;
    entry.lastUsedAt = this.now();
    return entry;
  }

  delete(ref: string): boolean {
    return this.entries.delete(ref);
  }

  clear(): number {
    const count = this.entries.size;
    this.entries.clear();
    return count;
  }

  stats(): ImageCacheStats {
    this.prune();
    let bytes = 0;
    for (const entry of this.entries.values()) bytes += entry.bytes;
    return { items: this.entries.size, bytes, maxItems: this.maxItems, maxBytes: this.maxBytes, ttlMs: this.ttlMs };
  }

  /** Supprime les entrees expirees. Appele avant chaque operation. */
  prune(): void {
    const limit = this.now() - this.ttlMs;
    for (const [ref, entry] of this.entries) {
      if (entry.lastUsedAt <= limit) this.entries.delete(ref);
    }
  }

  private enforceLimits(keepRef: string): void {
    while (this.entries.size > this.maxItems) {
      const victim = this.oldestRef(keepRef);
      if (!victim) break;
      this.entries.delete(victim);
    }
    let total = 0;
    for (const entry of this.entries.values()) total += entry.bytes;
    while (total > this.maxBytes && this.entries.size > 1) {
      const victim = this.oldestRef(keepRef);
      if (!victim) break;
      const removed = this.entries.get(victim);
      total -= removed?.bytes ?? 0;
      this.entries.delete(victim);
    }
  }

  private oldestRef(exceptRef: string): string | null {
    let oldest: CachedImage | null = null;
    for (const entry of this.entries.values()) {
      if (entry.ref === exceptRef) continue;
      if (!oldest || entry.lastUsedAt < oldest.lastUsedAt) oldest = entry;
    }
    return oldest?.ref ?? null;
  }
}
