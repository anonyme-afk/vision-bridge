import { describe, expect, it } from "vitest";
import { ImageCache } from "../src/images/image-cache.js";

const buf = (n: number) => Buffer.alloc(n, 0x41);

describe("ImageCache", () => {
  it("stocke et retrouve une image", () => {
    const cache = new ImageCache({ ttlMs: 60_000, maxItems: 5, maxBytes: 1_000_000 });
    const entry = cache.put("image/png", buf(10), "test");
    expect(entry.ref).toMatch(/^vbi_[0-9a-f]{32}$/);
    expect(cache.get(entry.ref)?.data.byteLength).toBe(10);
  });

  it("genere des references imprevisibles et distinctes", () => {
    const cache = new ImageCache({ ttlMs: 60_000, maxItems: 5, maxBytes: 1_000_000 });
    const a = cache.put("image/png", buf(1), "a");
    const b = cache.put("image/png", buf(1), "b");
    expect(a.ref).not.toBe(b.ref);
    expect(a.ref.length).toBeGreaterThan(20);
  });

  it("expire apres le delai d'inactivite", () => {
    let clock = 1_000;
    const cache = new ImageCache({ ttlMs: 5_000, maxItems: 5, maxBytes: 1_000_000, now: () => clock });
    const entry = cache.put("image/png", buf(4), "x");
    clock += 4_000;
    expect(cache.get(entry.ref)).not.toBeNull();
    // Le get precedent a rafraichi lastUsedAt : on laisse expirer depuis ce point.
    clock += 6_000;
    expect(cache.get(entry.ref)).toBeNull();
  });

  it("garde l'entree active a jour", () => {
    let clock = 1_000;
    const cache = new ImageCache({ ttlMs: 5_000, maxItems: 5, maxBytes: 1_000_000, now: () => clock });
    const entry = cache.put("image/png", buf(4), "x");
    clock += 4_000;
    expect(cache.get(entry.ref)).not.toBeNull();
    clock += 4_000;
    expect(cache.get(entry.ref)).not.toBeNull();
  });

  it("evince les entrees les plus anciennes au-dela de maxItems", () => {
    const cache = new ImageCache({ ttlMs: 60_000, maxItems: 2, maxBytes: 1_000_000 });
    const a = cache.put("image/png", buf(1), "a");
    const b = cache.put("image/png", buf(1), "b");
    const c = cache.put("image/png", buf(1), "c");
    expect(cache.get(a.ref)).toBeNull();
    expect(cache.get(b.ref)).not.toBeNull();
    expect(cache.get(c.ref)).not.toBeNull();
    expect(cache.stats().items).toBe(2);
  });

  it("respecte la limite d'octets", () => {
    const cache = new ImageCache({ ttlMs: 60_000, maxItems: 10, maxBytes: 100 });
    const a = cache.put("image/png", buf(60), "a");
    const b = cache.put("image/png", buf(60), "b");
    expect(cache.stats().bytes).toBeLessThanOrEqual(100);
    expect(cache.get(a.ref)).toBeNull();
    expect(cache.get(b.ref)).not.toBeNull();
  });

  it("supprime une entree", () => {
    const cache = new ImageCache({ ttlMs: 60_000, maxItems: 5, maxBytes: 1_000_000 });
    const entry = cache.put("image/png", buf(2), "x");
    expect(cache.delete(entry.ref)).toBe(true);
    expect(cache.get(entry.ref)).toBeNull();
    expect(cache.delete(entry.ref)).toBe(false);
  });
});
