import { clamp, lerp, mulberry32, Noise2, smoothstep, TAU, type Rng } from '../core/math'
import type { RouteConfig } from './routes'

/** World edge length in metres. The world is centred on the origin. */
export const SIZE = 1024
/** Height samples per side, one per metre. */
export const N = SIZE + 1
export const HALF = SIZE / 2
export const WATER_LEVEL = 0

/** How far from the trail its distance is still recorded. */
export const STAMP_RADIUS = 16
/** The loop crosses the river at plus and minus this x. */
export const LOOP_X = 345
export const LOOP_Z = 312
export const BRIDGE_DECK = 2.1
const FORD_DEPTH = 0.34

export const TREE = { fir: 0, firSlim: 1, pine: 2, broadleaf: 3 } as const
export const PLANT = { fern: 0, shrub: 1, sapling: 2 } as const
/** Size of the two kinds of fallen logs. */
export const LOG_LENGTH = [5.2, 6.4]
export const LOG_RADIUS = [0.24, 0.36]

/** Things placed in the world, `STRIDE` numbers each. */
export const STRIDE = 8
export const F = { x: 0, y: 1, z: 2, scale: 3, rot: 4, kind: 5, radius: 6, tint: 7 } as const

/** The way around. On a wild route it is hidden: it only proves that you can get through. */
export interface Trail {
  /** Number of points, one per metre. The last one connects to the first. */
  n: number
  width: number
  x: Float32Array
  y: Float32Array
  z: Float32Array
  /** Unit direction of travel. */
  tx: Float32Array
  tz: Float32Array
}

export interface Crossing {
  /** Index on the trail. */
  s: number
  x: number
  y: number
  z: number
  heading: number
  halfLength: number
}

export interface Control {
  s: number
  x: number
  y: number
  z: number
  /** Direction of travel, as a rotation around Y where 0 looks along +Z. */
  heading: number
  /** Distance between the two posts. */
  width: number
}

export interface World {
  cfg: RouteConfig
  heights: Float32Array
  /** Distance to the middle of the trail, at most STAMP_RADIUS. */
  trailDist: Float32Array
  /** The same distance with a sign: positive on the right-hand side. */
  trailSide: Float32Array
  trail: Trail
  river: River
  bridge: Crossing
  ford: Crossing
  start: Control
  /** In driving order. The last one is the finish. */
  controls: Control[]
  trees: Float32Array
  rocks: Float32Array
  logs: Float32Array
  stumps: Float32Array
  plants: Float32Array
}

export class River {
  private noise: Noise2
  constructor(
    seed: number,
    readonly lakeX: number,
    /** Where you can drive through the water, on routes without a trail. */
    readonly shallows: number[] = [],
  ) {
    this.noise = new Noise2(seed)
  }

  /** Middle of the river at this x. */
  z(x: number): number {
    // Straight where the trail crosses, so the bridge and the ford meet it square.
    const wander = smoothstep(0, 90, Math.abs(Math.abs(x) - LOOP_X))
    return this.noise.at(x / 120, 3.7) * 46 * wander
  }

  halfWidth(x: number): number {
    const d = (x - this.lakeX) / 52
    return 4.4 + this.noise.at(x / 37, 9.1) * 0.8 + 24 * Math.exp(-d * d)
  }

  /** 1 in the middle of a shallow stretch, 0 where the river has its normal depth. */
  shallow(x: number): number {
    return this.shallows.reduce((most, s) => Math.max(most, smoothstep(20, 12.5, Math.abs(x - s))), 0)
  }

  /** Distance from the middle of the river, corrected for its direction. */
  dist(x: number, z: number): number {
    const slope = (this.z(x + 1) - this.z(x - 1)) / 2
    return Math.abs(z - this.z(x)) / Math.hypot(1, slope)
  }
}

/** Objects lose their methods on the way from another thread. This gives them back. */
export const revive = (w: World): World => {
  Object.setPrototypeOf(w.river, River.prototype)
  Object.setPrototypeOf((w.river as unknown as { noise: Noise2 }).noise, Noise2.prototype)
  return w
}

export const idx = (ix: number, iz: number) => iz * N + ix

/** Ground height, on the same triangles as the mesh and the physics collider. */
export const heightAt = (heights: Float32Array, x: number, z: number): number => {
  const gx = clamp(x + HALF, 0, SIZE - 1e-3)
  const gz = clamp(z + HALF, 0, SIZE - 1e-3)
  const ix = Math.floor(gx)
  const iz = Math.floor(gz)
  const fx = gx - ix
  const fz = gz - iz
  const i = iz * N + ix
  const a = heights[i]
  const b = heights[i + 1]
  const c = heights[i + N]
  const d = heights[i + N + 1]
  return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz)
}

/** Bilinear sample of any per-metre grid. */
export const sampleGrid = (grid: Float32Array, x: number, z: number): number => {
  const gx = clamp(x + HALF, 0, SIZE - 1e-3)
  const gz = clamp(z + HALF, 0, SIZE - 1e-3)
  const ix = Math.floor(gx)
  const iz = Math.floor(gz)
  const fx = gx - ix
  const fz = gz - iz
  const i = iz * N + ix
  return lerp(lerp(grid[i], grid[i + 1], fx), lerp(grid[i + N], grid[i + N + 1], fx), fz)
}

export const headingOf = (dx: number, dz: number) => Math.atan2(dx, dz)

// ---------------------------------------------------------------- trail

export const smoothLoop = (src: Float64Array, sigma: number): Float64Array => {
  const n = src.length
  const r = Math.ceil(sigma * 3)
  const kernel = Array.from({ length: r * 2 + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)))
  const total = kernel.reduce((a, b) => a + b, 0)
  const out = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    let sum = 0
    for (let k = -r; k <= r; k++) sum += src[(i + k + n) % n] * kernel[k + r]
    out[i] = sum / total
  }
  return out
}

/** Closest curve that never climbs or drops faster than `grade`. */
export const limitGrade = (h: Float64Array, grade: number): Float64Array => {
  const n = h.length
  const low = h.slice()
  const high = h.slice()
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const p = (i + n - 1) % n
      low[i] = Math.min(low[i], low[p] + grade)
      high[i] = Math.max(high[i], high[p] - grade)
    }
    for (let i = n - 1; i >= 0; i--) {
      const p = (i + 1) % n
      low[i] = Math.min(low[i], low[p] + grade)
      high[i] = Math.max(high[i], high[p] - grade)
    }
  }
  return low.map((v, i) => (v + high[i]) / 2)
}

export const resampleLoop = (px: Float64Array, pz: Float64Array): [Float64Array, Float64Array] => {
  const m = px.length
  const cum = new Float64Array(m + 1)
  for (let i = 0; i < m; i++) cum[i + 1] = cum[i] + Math.hypot(px[(i + 1) % m] - px[i], pz[(i + 1) % m] - pz[i])
  const n = Math.round(cum[m])
  const step = cum[m] / n
  const ox = new Float64Array(n)
  const oz = new Float64Array(n)
  let j = 0
  for (let i = 0; i < n; i++) {
    const d = i * step
    while (cum[j + 1] < d) j++
    const t = (d - cum[j]) / (cum[j + 1] - cum[j])
    ox[i] = lerp(px[j], px[(j + 1) % m], t)
    oz[i] = lerp(pz[j], pz[(j + 1) % m], t)
  }
  return [ox, oz]
}

const layTrail = (cfg: RouteConfig, noise: Noise2): [Float64Array, Float64Array] => {
  const M = 4096
  let px = new Float64Array(M)
  let pz = new Float64Array(M)
  // Noise sampled on a circle repeats exactly after one lap.
  const swing = (theta: number, wavelength: number, offset: number) => {
    const r = LOOP_X / wavelength
    return noise.at(Math.cos(theta) * r + offset, Math.sin(theta) * r - offset)
  }
  for (let i = 0; i < M; i++) {
    // Start in the south, far from the river.
    const th = (cfg.clockwise ? -1 : 1) * (i / M) * TAU + Math.PI / 2
    const calm = smoothstep(0.1, 0.42, Math.abs(Math.sin(th)))
    const off =
      calm *
      (swing(th, cfg.meanderLength * 2.2, 11.3) * cfg.meander * 1.5 +
        swing(th, cfg.meanderLength, 47.9) * cfg.meander * 1.25 +
        swing(th, cfg.meanderLength * 0.45, 83.1) * cfg.meander * 0.42)
    px[i] = Math.cos(th) * (LOOP_X + off)
    pz[i] = Math.sin(th) * (LOOP_Z + off)
  }
  ;[px, pz] = resampleLoop(px, pz) as [Float64Array<ArrayBuffer>, Float64Array<ArrayBuffer>]
  px = smoothLoop(px, 5) as Float64Array<ArrayBuffer>
  pz = smoothLoop(pz, 5) as Float64Array<ArrayBuffer>
  return resampleLoop(px, pz)
}

// ---------------------------------------------------------------- world

export const generateTrailWorld = (cfg: RouteConfig, onProgress?: (p: number) => void): World => {
  const rng = mulberry32(cfg.seed)
  const hills = new Noise2(cfg.seed + 1)
  const detail = new Noise2(cfg.seed + 2)
  const clumps = new Noise2(cfg.seed + 3)
  const river = new River(cfg.seed + 4, cfg.lakeX)
  const heights = new Float32Array(N * N)

  // --- hills, valley and river bed
  for (let iz = 0; iz < N; iz++) {
    const z = iz - HALF
    for (let ix = 0; ix < N; ix++) {
      const x = ix - HALF
      const dr = river.dist(x, z)
      const hw = river.halfWidth(x)
      const beyond = Math.max(0, dr - hw)
      const valley = smoothstep(4, 165, beyond)
      const big = hills.fbm(x / 235, z / 235, 3) * 0.5 + 0.5
      const rim = smoothstep(395, 512, Math.max(Math.abs(x), Math.abs(z)))
      let h = 1.5 + beyond * 0.012
      h += valley * (big * cfg.relief + rim * 34)
      h += detail.fbm(x / 46, z / 46, 2) * 3.2 * smoothstep(3, 60, beyond)
      h += detail.fbm(x / 11, z / 11, 3) * (0.35 + 0.75 * valley)
      if (dr < hw + 7) {
        // Sandy bed that climbs to the bank.
        const bed = -1.35 + 1.15 * smoothstep(hw * 0.35, hw, dr) + detail.at(x / 5, z / 5) * 0.12
        h = lerp(bed, h, smoothstep(hw - 0.6, hw + 5.5, dr))
      }
      heights[idx(ix, iz)] = h
    }
  }
  onProgress?.(0.35)

  // --- trail
  const [px, pz] = layTrail(cfg, new Noise2(cfg.seed + 5))
  const n = px.length
  let profile = new Float64Array(n)
  for (let i = 0; i < n; i++) profile[i] = Math.max(1.5, heightAt(heights, px[i], pz[i]))
  profile = smoothLoop(profile, 13) as Float64Array<ArrayBuffer>
  profile = limitGrade(profile, cfg.maxGrade) as Float64Array<ArrayBuffer>
  profile = smoothLoop(profile, 4) as Float64Array<ArrayBuffer>

  const crossings: number[] = []
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    if (pz[i] - river.z(px[i]) > 0 !== pz[j] - river.z(px[j]) > 0) crossings.push(i)
  }
  const bridgeS = crossings.find((i) => px[i] > 0)!
  const fordS = crossings.find((i) => px[i] < 0)!
  const loopGap = (a: number, b: number) => {
    const d = Math.abs(a - b)
    return Math.min(d, n - d)
  }
  const bridgeHalf = Math.ceil(river.halfWidth(px[bridgeS]) + 5)
  const whoops = [0.18, 0.41, 0.83].map((t) => Math.round(n * (t + (rng() - 0.5) * 0.06)))
  for (let i = 0; i < n; i++) {
    for (const w of whoops) {
      const d = loopGap(i, w)
      if (d < 32) profile[i] += Math.sin((d / 11) * TAU) * 0.2 * cfg.roughness * smoothstep(32, 18, d)
    }
    // Come down to each crossing gently: no higher than an even climb away from it.
    const toFord = loopGap(i, fordS)
    const toBridge = loopGap(i, bridgeS)
    const climb = cfg.maxGrade * 0.85
    profile[i] = Math.min(profile[i], 1 + climb * toFord, BRIDGE_DECK + climb * Math.max(0, toBridge - bridgeHalf))
    profile[i] = lerp(-FORD_DEPTH, profile[i], smoothstep(3, 30, toFord))
    profile[i] = lerp(BRIDGE_DECK, profile[i], smoothstep(bridgeHalf + 2, bridgeHalf + 34, toBridge))
  }

  const trail: Trail = {
    n,
    width: cfg.trailWidth,
    x: Float32Array.from(px),
    y: Float32Array.from(profile),
    z: Float32Array.from(pz),
    tx: new Float32Array(n),
    tz: new Float32Array(n),
  }
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n
    const b = (i + 1) % n
    const dx = px[b] - px[a]
    const dz = pz[b] - pz[a]
    const l = Math.hypot(dx, dz)
    trail.tx[i] = dx / l
    trail.tz[i] = dz / l
  }

  // --- press the trail into the ground
  const trailDist = new Float32Array(N * N).fill(STAMP_RADIUS)
  const trailSide = new Float32Array(N * N).fill(STAMP_RADIUS)
  const trailS = new Float32Array(N * N).fill(-1)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    const ax = px[i]
    const az = pz[i]
    const ex = px[j] - ax
    const ez = pz[j] - az
    const ll = ex * ex + ez * ez
    const x0 = Math.max(0, Math.ceil(ax + HALF - STAMP_RADIUS))
    const x1 = Math.min(N - 1, Math.floor(ax + HALF + STAMP_RADIUS))
    const z0 = Math.max(0, Math.ceil(az + HALF - STAMP_RADIUS))
    const z1 = Math.min(N - 1, Math.floor(az + HALF + STAMP_RADIUS))
    for (let iz = z0; iz <= z1; iz++) {
      for (let ix = x0; ix <= x1; ix++) {
        const qx = ix - HALF - ax
        const qz = iz - HALF - az
        const t = clamp((qx * ex + qz * ez) / ll, 0, 1)
        const d = Math.hypot(qx - ex * t, qz - ez * t)
        const k = idx(ix, iz)
        if (d < trailDist[k]) {
          trailDist[k] = d
          trailSide[k] = ex * qz - ez * qx > 0 ? d : -d
          trailS[k] = i + t
        }
      }
    }
  }
  const half = cfg.trailWidth / 2
  for (let k = 0; k < N * N; k++) {
    const s = trailS[k]
    if (s < 0) continue
    const onBridge = loopGap(s, bridgeS) < bridgeHalf - 0.5
    if (onBridge) continue
    const x = (k % N) - HALF
    const z = Math.floor(k / N) - HALF
    const i = Math.floor(s) % n
    const y = lerp(profile[i], profile[(i + 1) % n], s - Math.floor(s))
    const bumps = detail.at(x / 6.3 + 90, z / 6.3) * 0.1 + detail.at(x / 2.7, z / 2.7 + 50) * 0.05
    const crown = 0.05 * (1 - Math.min(1, trailDist[k] / half) ** 2)
    const w = 1 - smoothstep(half + 0.5, half + 10, trailDist[k])
    heights[k] = lerp(heights[k], y + bumps * cfg.roughness + crown, w)
  }
  onProgress?.(0.55)

  const crossing = (s: number, halfLength: number): Crossing => ({
    s,
    x: px[s],
    y: profile[s],
    z: pz[s],
    heading: headingOf(trail.tx[s], trail.tz[s]),
    halfLength,
  })
  const bridge = crossing(bridgeS, bridgeHalf)
  const ford = crossing(fordS, 12)

  // --- controls
  const control = (s: number): Control => ({
    s,
    x: px[s % n],
    y: profile[s % n],
    z: pz[s % n],
    heading: headingOf(trail.tx[s % n], trail.tz[s % n]),
    width: cfg.trailWidth + 1.7,
  })
  const controls: Control[] = []
  for (let c = 1; c <= cfg.controls; c++) {
    let s = Math.round((n * c) / (cfg.controls + 1))
    for (const cross of [bridge, ford]) {
      const gap = s - cross.s
      const keep = cross.halfLength + 14
      if (Math.abs(gap) < keep) s = cross.s + (gap >= 0 ? keep : -keep)
    }
    controls.push(control(s))
  }
  controls.push(control(n))
  const start = control(0)

  const placed = scatter(cfg, rng, clumps, river, heights, trailDist, [start, ...controls])
  onProgress?.(0.8)

  return { cfg, heights, trailDist, trailSide, trail, river, bridge, ford, start, controls, ...placed }
}

// ---------------------------------------------------------------- trees, rocks and plants

const scatter = (
  cfg: RouteConfig,
  rng: Rng,
  clumps: Noise2,
  river: River,
  heights: Float32Array,
  trailDist: Float32Array,
  gates: Control[],
) => {
  const half = cfg.trailWidth / 2
  const trees: number[] = []
  const rocks: number[] = []
  const logs: number[] = []
  const stumps: number[] = []
  const plants: number[] = []

  const slopeAt = (x: number, z: number) =>
    Math.hypot(
      heightAt(heights, x + 1.5, z) - heightAt(heights, x - 1.5, z),
      heightAt(heights, x, z + 1.5) - heightAt(heights, x, z - 1.5),
    ) / 3
  const nearGate = (x: number, z: number, r: number) => gates.some((g) => Math.hypot(g.x - x, g.z - z) < r)
  const push = (list: number[], x: number, z: number, sink: number, scale: number, kind: number, radius: number) =>
    list.push(x, heightAt(heights, x, z) - sink, z, scale, rng() * TAU, kind, radius, rng())

  // Trees: one try per grid cell, moved around inside it.
  const CELL = 4.5
  const margin = HALF - 3
  for (let gz = -margin; gz < margin; gz += CELL) {
    for (let gx = -margin; gx < margin; gx += CELL) {
      const x = gx + rng() * CELL * 0.86
      const z = gz + rng() * CELL * 0.86
      const roll = rng()
      const dt = sampleGrid(trailDist, x, z)
      const forest = smoothstep(-0.62, 0.02, clumps.fbm(x / 74, z / 74, 2))
      const edge = 1 + 0.35 * smoothstep(half + 7, half + 2, dt)
      if (roll > cfg.treeDensity * (0.06 + 0.94 * forest) * edge) continue
      if (dt < half + 1.35 + rng() * 0.9) continue
      const beyond = river.dist(x, z) - river.halfWidth(x)
      if (beyond < 3.4 || nearGate(x, z, half + 3.2)) continue
      if (slopeAt(x, z) > 0.95) continue
      const region = clumps.fbm(x / 120 + 40, z / 120 - 40, 2) * 0.5 + 0.5
      const wet = smoothstep(70, 8, beyond) * 0.35
      const pick = rng()
      let kind: number
      // In winter there are only evergreens: a bare broadleaf tree would need its own model.
      if (cfg.weather !== 'snow' && pick < cfg.broadleaf * (0.4 + region * 1.2) + wet) kind = TREE.broadleaf
      else if (region > 0.56 ? rng() < 0.72 : rng() < 0.16) kind = TREE.pine
      else kind = rng() < 0.62 ? TREE.fir : TREE.firSlim
      const young = rng() < 0.2
      const scale = young ? 0.42 + rng() * 0.25 : 0.78 + rng() * 0.5
      const girth = [0.34, 0.24, 0.32, 0.27][kind]
      push(trees, x, z, 0.12, scale, kind, girth * scale)
    }
  }

  const wildSpot = (minTrail: number): [number, number] | null => {
    const x = (rng() * 2 - 1) * margin
    const z = (rng() * 2 - 1) * margin
    if (sampleGrid(trailDist, x, z) < minTrail || nearGate(x, z, 7)) return null
    if (river.dist(x, z) < river.halfWidth(x) + 1.5) return null
    return [x, z]
  }
  /** A spot close to the trail, where you see it and have to steer around it. */
  const trailSpot = (near: number, far: number): [number, number] | null => {
    const a = rng() * TAU
    const r = 210 + rng() * 210
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    const d = sampleGrid(trailDist, x, z)
    if (d < half + near || d > half + far || nearGate(x, z, 7)) return null
    if (river.dist(x, z) < river.halfWidth(x) + 1.5) return null
    return [x, z]
  }
  const fill = (tries: number, spot: () => [number, number] | null, add: (x: number, z: number) => void) => {
    for (let i = 0; i < tries; i++) {
      const p = spot()
      if (p) add(p[0], p[1])
    }
  }

  fill(1100 * cfg.rockDensity, () => wildSpot(half + 3), (x, z) => {
    const r = 0.35 + rng() ** 3 * 1.9
    push(rocks, x, z, r * 0.28, r, Math.floor(rng() * 6), r * 0.82)
  })
  fill(4200 * cfg.rockDensity, () => trailSpot(0.5, 3.6), (x, z) => {
    const r = 0.26 + rng() ** 2 * 0.85
    push(rocks, x, z, r * 0.3, r, Math.floor(rng() * 6), r * 0.82)
  })
  // Rocks in and along the river, for the look of it. Kept away from both crossings.
  for (let i = 0; i < 520; i++) {
    const x = (rng() * 2 - 1) * margin
    const hw = river.halfWidth(x)
    const z = river.z(x) + (rng() * 2 - 1) * (hw + 2.5)
    if (sampleGrid(trailDist, x, z) < half + 2.5) continue
    const r = 0.25 + rng() ** 2 * 0.9
    push(rocks, x, z, r * 0.35, r, Math.floor(rng() * 6), r * 0.8)
  }
  fill(420, () => wildSpot(half + 4.5), (x, z) => push(logs, x, z, 0, 0.8 + rng() * 0.5, Math.floor(rng() * 2), 0.27))
  fill(330, () => wildSpot(half + 1.6), (x, z) => push(stumps, x, z, 0.06, 0.7 + rng() * 0.6, 0, 0.42))

  // Undergrowth has no collider: you drive through it.
  for (let i = 0; i < 46000; i++) {
    const x = (rng() * 2 - 1) * margin
    const z = (rng() * 2 - 1) * margin
    const dt = sampleGrid(trailDist, x, z)
    if (dt < half + 0.55) continue
    const beyond = river.dist(x, z) - river.halfWidth(x)
    if (beyond < 1.2) continue
    const patch = clumps.fbm(x / 21 - 70, z / 21 + 70, 2)
    const kind = patch > 0.02 ? PLANT.fern : rng() < 0.62 ? PLANT.shrub : PLANT.sapling
    if (rng() > 0.35 + patch * 0.9 + smoothstep(half + 6, half, dt) * 0.35) continue
    if (slopeAt(x, z) > 0.9) continue
    // Snow buries the ferns and most of the shrubs.
    if (cfg.weather === 'snow' && (kind === PLANT.fern || (kind === PLANT.shrub && rng() < cfg.snow * 0.8))) continue
    push(plants, x, z, 0.03, 0.65 + rng() * 0.75, kind, 0)
  }

  return {
    trees: Float32Array.from(trees),
    rocks: Float32Array.from(rocks),
    logs: Float32Array.from(logs),
    stumps: Float32Array.from(stumps),
    plants: Float32Array.from(plants),
  }
}
