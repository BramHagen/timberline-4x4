export const TAU = Math.PI * 2

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
/** Frame-rate independent smoothing: how far to move toward a target in `dt` at the given rate. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

/** Wraps an angle to (-PI, PI]. */
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % TAU
  return a <= 0 ? a + Math.PI : a - Math.PI
}

export type Rng = () => number

export const mulberry32 = (seed: number): Rng => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Seeded 2D gradient noise, roughly in [-1, 1]. */
export class Noise2 {
  private perm = new Uint8Array(512)
  private gx = new Float32Array(256)
  private gy = new Float32Array(256)

  constructor(seed: number) {
    const rng = mulberry32(seed)
    const p = Array.from({ length: 256 }, (_, i) => i)
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      ;[p[i], p[j]] = [p[j], p[i]]
    }
    for (let i = 0; i < 512; i++) this.perm[i] = p[i & 255]
    for (let i = 0; i < 256; i++) {
      const a = (i / 256) * TAU
      this.gx[i] = Math.cos(a)
      this.gy[i] = Math.sin(a)
    }
  }

  at(x: number, y: number): number {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const fx = x - x0
    const fy = y - y0
    const X = x0 & 255
    const Y = y0 & 255
    const { perm, gx, gy } = this
    const a = perm[X] + Y
    const b = perm[X + 1] + Y
    const h00 = perm[a]
    const h10 = perm[b]
    const h01 = perm[a + 1]
    const h11 = perm[b + 1]
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    const n00 = gx[h00] * fx + gy[h00] * fy
    const n10 = gx[h10] * (fx - 1) + gy[h10] * fy
    const n01 = gx[h01] * fx + gy[h01] * (fy - 1)
    const n11 = gx[h11] * (fx - 1) + gy[h11] * (fy - 1)
    const nx0 = n00 + u * (n10 - n00)
    const nx1 = n01 + u * (n11 - n01)
    return (nx0 + v * (nx1 - nx0)) * 1.5
  }

  fbm(x: number, y: number, octaves: number, gain = 0.5): number {
    let sum = 0
    let amp = 1
    let norm = 0
    for (let i = 0; i < octaves; i++) {
      sum += this.at(x, y) * amp
      norm += amp
      amp *= gain
      // Rotate between octaves so the lattice never lines up.
      const nx = x * 1.6 - y * 1.2 + 17.3
      y = x * 1.2 + y * 1.6 - 9.1
      x = nx
    }
    return sum / norm
  }
}
