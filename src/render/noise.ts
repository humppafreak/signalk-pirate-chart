// Deterministic hash + value noise. Every random choice in the renderer goes
// through these, keyed by world position, zoom and seed, so neighbouring tiles
// always agree.

export function hash(a: number, b: number, c: number, seed = 0): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1442695041) ^ Math.imul(seed | 0, 2246822519)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

const fade = (t: number): number => t * t * (3 - 2 * t)

/** Value noise in [-1, 1]. */
export function vnoise(x: number, y: number, salt: number): number {
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const u = fade(x - ix)
  const v = fade(y - iy)
  const a = hash(ix, iy, salt)
  const b = hash(ix + 1, iy, salt)
  const c = hash(ix, iy + 1, salt)
  const d = hash(ix + 1, iy + 1, salt)
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1
}

export function fbm(x: number, y: number, salt: number, octaves = 4): number {
  let sum = 0
  let amp = 0.5
  let f = 1
  let norm = 0
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * f, y * f, salt + i * 17)
    norm += amp
    amp *= 0.5
    f *= 2.03
  }
  return sum / norm
}
