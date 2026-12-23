import { DataUtils } from 'three'
import { describe, expect, it } from 'vitest'
import { assetFiles } from '../src/render/files'
import { generateWorld } from '../src/world/generate'
import { bakeGround, sunOf, toHalf } from '../src/world/ground'
import { EVERY_ROUTE, ROUTES } from '../src/world/routes'
import { HALF, N } from '../src/world/worldgen'

describe('ground', () => {
  it('packs heights exactly like three.js', () => {
    let wrong = 0
    // Every size of number, from far too small to far too big.
    for (let e = -30; e < 20; e++)
      for (let i = 0; i < 400; i++) {
        const v = (1 + i / 400) * 2 ** e
        if (toHalf(v) !== DataUtils.toHalfFloat(v) || toHalf(-v) !== DataUtils.toHalfFloat(-v)) wrong++
      }
    expect(wrong).toBe(0)
    expect(toHalf(0)).toBe(0)
  })

  it.each(EVERY_ROUTE)('knows where the sun is on $id', (cfg) => {
    const [x, y, z] = sunOf(cfg)
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 6)
    expect(y).toBeGreaterThanOrEqual(Math.sin((cfg.sky.minElevation * Math.PI) / 180) - 1e-9)
  })

  it('puts the river, the trail and the shade where they are in the world', () => {
    const cfg = ROUTES[0]
    const w = generateWorld(cfg)
    const { height, light, trail } = bakeGround(w, sunOf(cfg))
    let dark = 0
    for (let k = 0; k < N * N; k += 997) {
      const x = (k % N) - HALF
      const z = Math.floor(k / N) - HALF
      const river = Math.min(1, Math.max(0, 1 - (w.river.dist(x, z) - w.river.halfWidth(x)) / 9))
      expect(Math.abs(trail[k * 4 + 2] / 255 - river)).toBeLessThan(0.0021)
      expect(Math.abs(trail[k * 4 + 1] / 255 - Math.min(1, w.trailDist[k] / 16))).toBeLessThan(0.0021)
      expect(height[k]).toBe(DataUtils.toHalfFloat(w.heights[k]))
      if (light[k * 4 + 3] < 128) dark++
    }
    // A forest: some shade, some sun.
    const share = dark / Math.ceil((N * N) / 997)
    expect(share).toBeGreaterThan(0.1)
    expect(share).toBeLessThan(0.95)
  })
})

const files = new Set(Object.keys(import.meta.glob('../public/**')))

describe('downloads', () => {
  it.each([true, false])('asks only for files that exist (small ground: %s)', (small) => {
    for (const path of [...assetFiles(small), ...EVERY_ROUTE.map((r) => `sky/${r.sky.id}.jpg`)]) expect(files.has(`../public/${path}`), path).toBe(true)
  })
})
