// Seeded noise for the Pixel Road: a hash, value noise, a little fBm and the
// 4×4 Bayer matrix the 16-bit dithering uses. Everything the world draws comes
// from these and a seed, so the same ride shows the same world every time.

export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
/** Smoothstep on 0..1. */
export const smooth = (t: number): number => t * t * (3 - 2 * t)
/** A modulo that is never negative. */
export const mod = (a: number, n: number): number => ((a % n) + n) % n

/** A well-mixed hash of an integer and a seed, in [0, 1). */
export function hash(i: number, seed: number): number {
  let x = Math.imul(i | 0, 374761393) ^ Math.imul((seed | 0) + 1013, 668265263)
  x = Math.imul(x ^ (x >>> 13), 1274126177)
  x ^= x >>> 16
  return (x >>> 0) / 4294967296
}

/** Value noise: a smooth curve through one hashed value per integer. */
export function vnoise(x: number, seed: number): number {
  const i = Math.floor(x)
  return lerp(hash(i, seed), hash(i + 1, seed), smooth(x - i))
}

/** Three octaves of value noise, in [0, 1). */
export function fbm(x: number, seed: number): number {
  return vnoise(x, seed) * 0.6 + vnoise(x * 2.1, seed + 7) * 0.28 + vnoise(x * 4.3, seed + 13) * 0.12
}

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16)

/** The ordered-dither threshold for a pixel, in (0, 1). */
export function bayer(x: number, y: number): number {
  return BAYER[((y & 3) << 2) | (x & 3)] ?? 0.5
}

/** A stable 32-bit seed from a ride id (FNV-1a). */
export function seedFromId(id: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}
