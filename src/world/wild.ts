import { clamp, lerp, mulberry32, Noise2, smoothstep, TAU, type Rng } from '../core/math'
import type { RouteConfig } from './routes'
import { alongLog, Ways, type Point } from './ways'
import { BRIDGE_DECK, F, HALF, headingOf, heightAt, idx, LOOP_X, LOOP_Z, N, PLANT, resampleLoop, River, smoothLoop, STAMP_RADIUS, STRIDE, TREE, type Control, type Crossing, type Trail, type World } from './worldgen'

/** Free space beside the hidden way. Only the few things that stand closer are taken out. */
const CLEARANCE = 2.2
/** How much the hidden way is smoothed, in metres. The longest car needs bends of more than five metres. */
const WIDE = 5.5
/** You reach a control from any side, so its flags stand further apart than on a trail. */
const GATE_WIDTH = 9

/**
 * A forest without a trail. First comes the forest, then the controls, and only then the
 * way between them. That way is never shown: it proves that every control can be reached.
 */
export const generateWild = (cfg: RouteConfig, onProgress?: (p: number) => void): World => {
  const rng = mulberry32(cfg.seed)
  const hills = new Noise2(cfg.seed + 1)
  const detail = new Noise2(cfg.seed + 2)
  const clumps = new Noise2(cfg.seed + 3)
  const crags = new Noise2(cfg.seed + 6)
  // The bridge is far out on one side. The fords are spread over the rest, away from the lake.
  const river = new River(cfg.seed + 4, cfg.lakeX, [-LOOP_X, cfg.lakeX > 0 ? -95 : 95, cfg.lakeX > 0 ? 268 : -268 + 20])
  const bridgeHalf = Math.ceil(river.halfWidth(LOOP_X) + 5)
  const bridgeZ = river.z(LOOP_X)

  const heights = new Float32Array(N * N)
  for (let iz = 0; iz < N; iz++) {
    const z = iz - HALF
    for (let ix = 0; ix < N; ix++) {
      const x = ix - HALF
      const dr = river.dist(x, z)
      const hw = river.halfWidth(x)
      const beyond = Math.max(0, dr - hw)
      const valley = smoothstep(4, 165, beyond)
      const big = hills.fbm(x / 250, z / 250, 3) * 0.5 + 0.5
      const rim = smoothstep(395, 512, Math.max(Math.abs(x), Math.abs(z)))
      let h = 1.5 + beyond * 0.012
      h += valley * (big * cfg.relief + rim * 34)
      h += detail.fbm(x / 46, z / 46, 2) * 2.2 * smoothstep(3, 60, beyond)
      h += detail.fbm(x / 11, z / 11, 3) * (0.12 + 0.26 * valley) * cfg.roughness
      // Crags: short, steep steps that you have to drive around.
      h += smoothstep(0.24, 0.33, crags.fbm(x / 78, z / 78, 2)) * 3.6 * smoothstep(20, 60, beyond)
      if (dr < hw + 16) {
        const shallow = river.shallow(x)
        const bed = lerp(-1.75 + 1.5 * smoothstep(hw * 0.45, hw, dr), -0.36, shallow) + detail.at(x / 5, z / 5) * 0.08
        h = lerp(bed, h, smoothstep(hw - 0.6, hw + lerp(5.5, 14, shallow), dr))
      }
      // The banks come up to the deck of the bridge.
      const end = Math.hypot(Math.max(0, Math.abs(z - bridgeZ) - bridgeHalf - 2), Math.max(0, Math.abs(x - LOOP_X) - 2))
      if (end < 28) h = lerp(h, BRIDGE_DECK - 0.02, smoothstep(28, 4, end) * smoothstep(hw, hw + 4.5, dr))
      heights[idx(ix, iz)] = h
    }
  }
  onProgress?.(0.35)

  const slopeAt = (x: number, z: number) => Math.hypot(heightAt(heights, x + 2, z) - heightAt(heights, x - 2, z), heightAt(heights, x, z + 2) - heightAt(heights, x, z - 2)) / 4
  const beyondRiver = (x: number, z: number) => river.dist(x, z) - river.halfWidth(x)

  // --- controls: in turn far out and further in, each on the flattest open spot nearby
  const thickAt = (x: number, z: number) => smoothstep(0.02, 0.34, clumps.fbm(x / 58 + 30, z / 58 - 30, 2))
  const spots: Point[] = []
  for (let c = 0; c <= cfg.controls; c++) {
    const th = (cfg.clockwise ? -1 : 1) * ((c + (c ? (rng() - 0.5) * 0.35 : 0)) / (cfg.controls + 1)) * TAU + Math.PI / 2
    const r = c === 0 ? 0.92 : c % 2 ? 0.92 + rng() * 0.2 : 0.5 + rng() * 0.22
    let best = Infinity
    let spot: Point = [0, 0]
    for (let i = 0; i < 160; i++) {
      const x = clamp(Math.cos(th) * LOOP_X * r + (rng() - 0.5) * 90, -HALF + 70, HALF - 70)
      const z = clamp(Math.sin(th) * LOOP_Z * r + (rng() - 0.5) * 90, -HALF + 70, HALF - 70)
      let score = thickAt(x, z) * 0.5 + smoothstep(40, 16, beyondRiver(x, z)) * 4
      for (const [dx, dz] of [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]]) score += slopeAt(x + dx, z + dz)
      if (Math.hypot(x - LOOP_X, z - bridgeZ) < 60) score += 4
      if (score < best) {
        best = score
        spot = [x, z]
      }
    }
    spots.push(spot)
  }

  const placed = scatterWild(cfg, rng, clumps, thickAt, slopeAt, beyondRiver, heights, river, spots)
  onProgress?.(0.65)

  // --- the hidden way
  const bridgeAt = { x: LOOP_X, z: bridgeZ, halfLength: bridgeHalf }
  const ways = new Ways({ heights, river, bridge: bridgeAt, ...placed }, cfg.maxGrade)
  const rough: Point[] = []
  const marks: number[] = []
  spots.forEach((p, c) => {
    marks.push(rough.length)
    const behind = [rough[rough.length - 13], c === spots.length - 1 ? rough[13] : undefined].filter((b) => b !== undefined)
    rough.push(...evenly(ways.find(p, spots[(c + 1) % spots.length], { force: true, behind })!))
  })
  onProgress?.(0.85)
  const sx = smoothLoop(Float64Array.from(rough, (p) => p[0]), WIDE)
  const sz = smoothLoop(Float64Array.from(rough, (p) => p[1]), WIDE)
  const [px, pz] = resampleLoop(sx, sz)
  const n = px.length
  const onBridge = (x: number, z: number) => Math.abs(x - LOOP_X) < 3 && Math.abs(z - bridgeZ) < bridgeHalf + 0.5
  const trail: Trail = {
    n, width: cfg.trailWidth, x: Float32Array.from(px), z: Float32Array.from(pz),
    y: Float32Array.from(px, (x, i) => (onBridge(x, pz[i]) ? BRIDGE_DECK : heightAt(heights, x, pz[i]))),
    tx: new Float32Array(n), tz: new Float32Array(n),
  }
  for (let i = 0; i < n; i++) {
    const dx = px[(i + 1) % n] - px[(i + n - 1) % n]
    const dz = pz[(i + 1) % n] - pz[(i + n - 1) % n]
    const l = Math.hypot(dx, dz)
    trail.tx[i] = dx / l
    trail.tz[i] = dz / l
  }
  const nearest = (x: number, z: number, from = 0, to = n) => {
    let best = Infinity
    let at = from
    for (let i = from; i < to; i++) {
      const d = (px[i % n] - x) ** 2 + (pz[i % n] - z) ** 2
      if (d < best) {
        best = d
        at = i
      }
    }
    return at
  }

  const control = (s: number): Control => ({
    s, x: px[s % n], y: trail.y[s % n], z: pz[s % n], heading: headingOf(trail.tx[s % n], trail.tz[s % n]), width: GATE_WIDTH,
  })
  const gates = marks.slice(1).map((m) => {
    const guess = Math.round((m / rough.length) * n)
    return control(nearest(sx[m], sz[m], Math.max(1, guess - 60), Math.min(n, guess + 60)))
  })
  // The way starts at the first point by itself, so the start and the finish are the same place.
  const start = control(0)
  const controls = [...gates, control(n)]

  const crossing = (x: number, z: number, heading: number, halfLength: number, y: number): Crossing => ({ s: nearest(x, z), x, y, z, heading, halfLength })
  const bridge = crossing(LOOP_X, bridgeZ, 0, bridgeHalf, BRIDGE_DECK)
  // The first ford of the hidden way, or simply the first one on the map.
  let ford = crossing(river.shallows[0], river.z(river.shallows[0]), 0, 12, -0.36)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    if (pz[i] - river.z(px[i]) > 0 === pz[j] - river.z(px[j]) > 0 || onBridge(px[i], pz[i])) continue
    ford = crossing(px[i], pz[i], headingOf(trail.tx[i], trail.tz[i]), 12, trail.y[i])
    break
  }

  const far = () => new Float32Array(N * N).fill(STAMP_RADIUS)
  onProgress?.(1)
  return { cfg, heights, trailDist: far(), trailSide: far(), trail, river, bridge, ford, start, controls, ...clear(placed, trail, start, gates) }
}

/** The same line with a point on every metre, without its last point. */
const evenly = (way: Point[]): Point[] => {
  const out: Point[] = []
  let left = 0
  for (let i = 1; i < way.length; i++) {
    const [ax, az] = way[i - 1]
    const dx = way[i][0] - ax
    const dz = way[i][1] - az
    const l = Math.hypot(dx, dz)
    for (; left < l; left++) out.push([ax + (dx * left) / l, az + (dz * left) / l])
    left -= l
  }
  return out
}

type Placed = Pick<World, 'trees' | 'rocks' | 'logs' | 'stumps' | 'plants'>

/** Takes out what stands right on the hidden way or against the posts of a control. */
const clear = (placed: Placed, trail: Trail, start: Control, gates: Control[]): Placed => {
  const cell = 8
  const grid = new Map<number, number[]>()
  const key = (a: number, b: number) => (a + 512) * 2048 + b + 512
  for (let i = 0; i < trail.n; i++) {
    const k = key(Math.floor(trail.x[i] / cell), Math.floor(trail.z[i] / cell))
    grid.get(k)?.push(i) ?? grid.set(k, [i])
  }
  const blocks = (x: number, z: number, r: number) => {
    if ([start, ...gates].some((g) => Math.hypot(g.x - x, g.z - z) < g.width / 2 + 0.6 + r)) return true
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const i of grid.get(key(Math.floor(x / cell) + a, Math.floor(z / cell) + b)) ?? []) if (Math.hypot(trail.x[i] - x, trail.z[i] - z) - r < CLEARANCE) return true
    return false
  }
  const keep = (list: Float32Array, hit: (i: number) => boolean) => {
    const out: number[] = []
    for (let i = 0; i < list.length; i += STRIDE) if (!hit(i)) for (let k = 0; k < STRIDE; k++) out.push(list[i + k])
    return Float32Array.from(out)
  }
  const round = (list: Float32Array, size = (i: number) => list[i + F.radius]) => keep(list, (i) => blocks(list[i + F.x], list[i + F.z], size(i)))
  return {
    trees: round(placed.trees),
    rocks: round(placed.rocks),
    stumps: round(placed.stumps, (i) => placed.stumps[i + F.radius] * placed.stumps[i + F.scale]),
    logs: keep(placed.logs, (i) => alongLog(placed.logs, i).some(([x, z, r]) => blocks(x, z, r))),
    plants: placed.plants,
  }
}

/** Open woods with room between the trunks, thickets you had better drive around, and clearings. */
const scatterWild = (
  cfg: RouteConfig,
  rng: Rng,
  clumps: Noise2,
  thickAt: (x: number, z: number) => number,
  slopeAt: (x: number, z: number) => number,
  beyondRiver: (x: number, z: number) => number,
  heights: Float32Array,
  river: River,
  spots: Point[],
): Placed => {
  const trees: number[] = []
  const rocks: number[] = []
  const logs: number[] = []
  const stumps: number[] = []
  const plants: number[] = []
  const margin = HALF - 3
  const push = (list: number[], x: number, z: number, sink: number, scale: number, kind: number, radius: number) =>
    list.push(x, heightAt(heights, x, z) - sink, z, scale, rng() * TAU, kind, radius, rng())
  const nearSpot = (x: number, z: number, r: number) => spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < r)
  const nearCrossing = (x: number, z: number) => (Math.abs(x - LOOP_X) < 5 && Math.abs(z - river.z(x)) < 34) || (river.shallow(x) > 0.1 && beyondRiver(x, z) < 14)

  const CELL = 4.5
  for (let gz = -margin; gz < margin; gz += CELL)
    for (let gx = -margin; gx < margin; gx += CELL) {
      const x = gx + rng() * CELL * 0.86
      const z = gz + rng() * CELL * 0.86
      const roll = rng()
      const forest = smoothstep(-0.5, -0.12, clumps.fbm(x / 74, z / 74, 2))
      const thick = thickAt(x, z)
      // The edge of the world is closed.
      const rim = smoothstep(430, 490, Math.max(Math.abs(x), Math.abs(z)))
      if (roll > cfg.treeDensity * Math.max(rim, (0.04 + 0.96 * forest) * lerp(0.34, 1.2, thick))) continue
      if (beyondRiver(x, z) < 3.4 || nearCrossing(x, z) || nearSpot(x, z, 8) || slopeAt(x, z) > 0.95) continue
      const region = clumps.fbm(x / 120 + 40, z / 120 - 40, 2) * 0.5 + 0.5
      const wet = smoothstep(70, 8, beyondRiver(x, z)) * 0.35
      const pick = rng()
      const young = rng() < lerp(0.06, 0.45, thick)
      let kind: number
      if (cfg.weather !== 'snow' && pick < cfg.broadleaf * (0.4 + region * 1.2) + wet) kind = TREE.broadleaf
      // Open woods have high crowns, so you can see where you are going. Thickets are closed down to the ground.
      else if (rng() < lerp(0.62, 0.12, thick)) kind = TREE.pine
      else kind = rng() < lerp(0.25, 0.7, thick) ? TREE.fir : TREE.firSlim
      const scale = young ? 0.42 + rng() * 0.25 : 0.82 + rng() * 0.5
      push(trees, x, z, 0.12, scale, kind, [0.34, 0.24, 0.32, 0.27][kind] * scale)
    }

  const anywhere = (tries: number, add: (x: number, z: number) => void) => {
    for (let i = 0; i < tries; i++) {
      const x = (rng() * 2 - 1) * margin
      const z = (rng() * 2 - 1) * margin
      if (beyondRiver(x, z) > 1.5 && !nearSpot(x, z, 8) && !nearCrossing(x, z)) add(x, z)
    }
  }
  // Big enough to see in time, also in the snow.
  anywhere(1900 * cfg.rockDensity, (x, z) => {
    const r = 0.5 + rng() ** 2.4 * 1.8
    push(rocks, x, z, r * 0.28, r, Math.floor(rng() * 6), r * 0.82)
  })
  for (let i = 0; i < 520; i++) {
    const x = (rng() * 2 - 1) * margin
    const z = river.z(x) + (rng() * 2 - 1) * (river.halfWidth(x) + 2.5)
    const r = 0.25 + rng() ** 2 * 0.9
    if (!nearCrossing(x, z)) push(rocks, x, z, r * 0.35, r, Math.floor(rng() * 6), r * 0.8)
  }
  anywhere(620, (x, z) => push(logs, x, z, 0, 0.8 + rng() * 0.5, Math.floor(rng() * 2), 0.27))
  anywhere(300, (x, z) => push(stumps, x, z, 0.06, 0.7 + rng() * 0.6, 0, 0.42))

  for (let i = 0; i < 46000; i++) {
    const x = (rng() * 2 - 1) * margin
    const z = (rng() * 2 - 1) * margin
    if (beyondRiver(x, z) < 1.2) continue
    const patch = clumps.fbm(x / 21 - 70, z / 21 + 70, 2)
    const kind = patch > 0.02 ? PLANT.fern : rng() < 0.62 ? PLANT.shrub : PLANT.sapling
    if (rng() > 0.35 + patch * 0.9 || slopeAt(x, z) > 0.9 || nearSpot(x, z, 5)) continue
    if (cfg.weather === 'snow' && (kind === PLANT.fern || (kind === PLANT.shrub && rng() < cfg.snow * 0.8))) continue
    push(plants, x, z, 0.03, 0.65 + rng() * 0.75, kind, 0)
  }
  return { trees: Float32Array.from(trees), rocks: Float32Array.from(rocks), logs: Float32Array.from(logs), stumps: Float32Array.from(stumps), plants: Float32Array.from(plants) }
}
