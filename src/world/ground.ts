import { clamp } from '../core/math'
import type { RouteConfig } from './routes'
import { F, HALF, N, STRIDE, TREE, type World } from './worldgen'

/** What the shaders need to know about each square metre of ground, ready to go to the graphics card. */
export interface GroundMaps {
  /** Height in metres, as half floats so every GPU can blend them. */
  height: Uint16Array<ArrayBuffer>
  /** Slope X, slope Z, open sky, sunlight through the canopy. */
  light: Uint8Array<ArrayBuffer>
  /** Distance to the trail with its side, plain distance, river bed, moisture. */
  trail: Uint8Array<ArrayBuffer>
}

/** Where the sun stands in each sky picture: direction and height in radians. Made by `tools/assets/suns.mjs`. */
const SUNS: Record<string, [azimuth: number, elevation: number]> = {
  midday: [-2.5428, 0.8235],
  'late-afternoon': [-2.5131, 0.3338],
  dusk: [-2.5553, 0.2552],
  moonlight: [-2.512, 1.059],
  rainclouds: [2.9268, 0.607],
  snowclouds: [-2.5711, 0.8331],
}

export const sunOf = ({ sky }: RouteConfig): [x: number, y: number, z: number] => {
  const [az, height] = SUNS[sky.id]
  const el = Math.max(height, (sky.minElevation * Math.PI) / 180)
  return [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)]
}

const float = new Float32Array(1)
const bits = new Uint32Array(float.buffer)
/** Rounds down like three.js does. */
export const toHalf = (v: number): number => {
  float[0] = clamp(v, -65504, 65504)
  const b = bits[0]
  const sign = (b >>> 16) & 0x8000
  const e = ((b >>> 23) & 0xff) - 127
  const m = b & 0x7fffff
  if (e < -24) return sign
  if (e < -14) return sign | ((0x400 >> (-e - 14)) + (m >> (-e - 1)))
  return sign | (((e + 15) << 10) + (m >> 13))
}

/** Works out everything the shaders need to know about the ground. */
export const bakeGround = (w: World, [sunX, sunY, sunZ]: [number, number, number]): GroundMaps => {
  const { heights, river } = w
  const sl = Math.hypot(sunX, sunZ) || 1
  const dx = sunX / sl
  const dz = sunZ / sl

  // Tree crowns as soft discs: straight down for the ambient light, along the sun for the shade.
  const shade = new Float32Array(N * N)
  const cover = new Float32Array(N * N)
  const stamp = (grid: Float32Array, x: number, z: number, r: number, amount: number, stretch = 0) => {
    const reach = r + Math.abs(stretch)
    const x0 = Math.max(0, Math.floor(x + HALF - reach))
    const x1 = Math.min(N - 1, Math.ceil(x + HALF + reach))
    const z0 = Math.max(0, Math.floor(z + HALF - reach))
    const z1 = Math.min(N - 1, Math.ceil(z + HALF + reach))
    for (let iz = z0; iz <= z1; iz++)
      for (let ix = x0; ix <= x1; ix++) {
        const qx = ix - HALF - x
        const qz = iz - HALF - z
        const along = qx * dx + qz * dz
        const across = qz * dx - qx * dz
        const d = (Math.max(0, Math.abs(along) - Math.abs(stretch)) ** 2 + across * across) / (r * r)
        if (d < 1) grid[iz * N + ix] += amount * (1 - d)
      }
  }
  const flat = sl / Math.max(sunY, 0.2)
  for (let i = 0; i < w.trees.length; i += STRIDE) {
    const kind = w.trees[i + F.kind]
    const s = w.trees[i + F.scale]
    const x = w.trees[i + F.x]
    const z = w.trees[i + F.z]
    const crown = [3.0, 1.9, 3.1, 3.6][kind] * s
    stamp(cover, x, z, crown * 1.25, kind === TREE.firSlim ? 0.42 : 0.62)
    const mid = [7.5, 9, 12, 8.5][kind] * s
    const off = Math.min(mid * flat, 42)
    stamp(shade, x - dx * off, z - dz * off, crown * 0.8, 0.95, Math.min(4 * s * flat, 13))
  }

  const height = new Uint16Array(N * N)
  const light = new Uint8Array(N * N * 4)
  const trail = new Uint8Array(N * N * 4)
  const byte = (v: number) => clamp(Math.round(v * 255), 0, 255)
  // The shape of the river only depends on X, so work it out once per column.
  const column = (f: (x: number) => number) => Float64Array.from({ length: N }, (_, ix) => f(ix - HALF))
  const width = column((x) => river.halfWidth(x))
  const middle = column((x) => river.z(x))
  const slant = column((x) => Math.hypot(1, (river.z(x + 1) - river.z(x - 1)) / 2))
  for (let iz = 0; iz < N; iz++)
    for (let ix = 0; ix < N; ix++) {
      const k = iz * N + ix
      height[k] = toHalf(heights[k])
      const hx = heights[iz * N + Math.min(N - 1, ix + 1)] - heights[iz * N + Math.max(0, ix - 1)]
      const hz = heights[Math.min(N - 1, iz + 1) * N + ix] - heights[Math.max(0, iz - 1) * N + ix]
      const l = Math.hypot(hx, 2, hz)
      light[k * 4] = byte((-hx / l) * 0.5 + 0.5)
      light[k * 4 + 1] = byte((-hz / l) * 0.5 + 0.5)
      light[k * 4 + 2] = byte(0.3 + 0.7 * Math.exp(-cover[k] * 0.95))
      light[k * 4 + 3] = byte(0.06 + 0.94 * Math.exp(-shade[k] * 1.5))
      trail[k * 4] = byte(w.trailSide[k] / 16 + 0.5)
      trail[k * 4 + 1] = byte(w.trailDist[k] / 16)
      const beyond = Math.abs(iz - HALF - middle[ix]) / slant[ix] - width[ix]
      trail[k * 4 + 2] = byte(1 - beyond / 9)
      trail[k * 4 + 3] = byte(1 - beyond / 60)
    }
  return { height, light, trail }
}
