import * as THREE from 'three'
import { clamp } from '../core/math'
import { F, HALF, N, STRIDE, TREE, type World } from '../world/worldgen'

export interface GroundData {
  /** Height in metres, half floats so every GPU can blend them. */
  height: THREE.DataTexture
  /** Slope X, slope Z, open sky, sunlight through the canopy. */
  light: THREE.DataTexture
  /** Distance to the trail with its side, plain distance, river bed, moisture. */
  trail: THREE.DataTexture
  /** Open sky and sunlight as numbers, for things lit on the CPU. */
  canopy: (x: number, z: number) => { open: number; sun: number }
}

/** Bakes everything the shaders need to know about each square metre of ground. */
export const bakeGround = (w: World, sun: THREE.Vector3): GroundData => {
  const { heights } = w

  // Tree crowns as soft discs: straight down for the ambient light, along the sun for the shade.
  const shade = new Float32Array(N * N)
  const cover = new Float32Array(N * N)
  const stamp = (grid: Float32Array, x: number, z: number, r: number, amount: number, stretch = 0) => {
    const reach = r + Math.abs(stretch)
    const sl = Math.hypot(sun.x, sun.z) || 1
    const dx = sun.x / sl
    const dz = sun.z / sl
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
  const flat = Math.hypot(sun.x, sun.z) / Math.max(sun.y, 0.2)
  for (let i = 0; i < w.trees.length; i += STRIDE) {
    const kind = w.trees[i + F.kind]
    const s = w.trees[i + F.scale]
    const x = w.trees[i + F.x]
    const z = w.trees[i + F.z]
    const crown = [3.0, 1.9, 3.1, 3.6][kind] * s
    stamp(cover, x, z, crown * 1.25, kind === TREE.firSlim ? 0.42 : 0.62)
    const mid = [7.5, 9, 12, 8.5][kind] * s
    const off = Math.min(mid * flat, 42)
    stamp(shade, x - (sun.x / Math.hypot(sun.x, sun.z)) * off, z - (sun.z / Math.hypot(sun.x, sun.z)) * off, crown * 0.8, 0.95, Math.min(4 * s * flat, 13))
  }

  const height = new Uint16Array(N * N)
  const light = new Uint8Array(N * N * 4)
  const trail = new Uint8Array(N * N * 4)
  const byte = (v: number) => clamp(Math.round(v * 255), 0, 255)
  for (let iz = 0; iz < N; iz++)
    for (let ix = 0; ix < N; ix++) {
      const k = iz * N + ix
      height[k] = THREE.DataUtils.toHalfFloat(heights[k])
      const dx = heights[iz * N + Math.min(N - 1, ix + 1)] - heights[iz * N + Math.max(0, ix - 1)]
      const dz = heights[Math.min(N - 1, iz + 1) * N + ix] - heights[Math.max(0, iz - 1) * N + ix]
      const l = Math.hypot(dx, 2, dz)
      light[k * 4] = byte((-dx / l) * 0.5 + 0.5)
      light[k * 4 + 1] = byte((-dz / l) * 0.5 + 0.5)
      light[k * 4 + 2] = byte(0.3 + 0.7 * Math.exp(-cover[k] * 0.95))
      light[k * 4 + 3] = byte(0.06 + 0.94 * Math.exp(-shade[k] * 1.5))
      trail[k * 4] = byte(w.trailSide[k] / 16 + 0.5)
      trail[k * 4 + 1] = byte(w.trailDist[k] / 16)
      const x = ix - HALF
      const beyond = w.river.dist(x, iz - HALF) - w.river.halfWidth(x)
      trail[k * 4 + 2] = byte(1 - beyond / 9)
      trail[k * 4 + 3] = byte(1 - beyond / 60)
    }

  const make = (data: Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer>, format: THREE.PixelFormat, type: THREE.TextureDataType, mips: boolean) => {
    const t = new THREE.DataTexture(data, N, N, format, type)
    t.magFilter = THREE.LinearFilter
    t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
    t.generateMipmaps = mips
    t.needsUpdate = true
    return t
  }
  return {
    height: make(height, THREE.RedFormat, THREE.HalfFloatType, false),
    light: make(light, THREE.RGBAFormat, THREE.UnsignedByteType, true),
    trail: make(trail, THREE.RGBAFormat, THREE.UnsignedByteType, true),
    canopy: (x, z) => {
      const k = (clamp(Math.round(z + HALF), 0, N - 1) * N + clamp(Math.round(x + HALF), 0, N - 1)) * 4
      return { open: light[k + 2] / 255, sun: light[k + 3] / 255 }
    },
  }
}
