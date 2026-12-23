import { beforeAll, describe, expect, it } from 'vitest'
import { METRE, SIZE, UNIT } from '../../src/game/ghost'
import { VEHICLES } from '../../src/game/vehicles'
import { initPhysics } from '../../src/physics/physics'
import { SURFACES } from '../../src/physics/surfaces'
import { generateWorld } from '../../src/world/generate'
import { ROUTES } from '../../src/world/routes'
import { F, heightAt, STRIDE, type World } from '../../src/world/worldgen'
import { check } from '../src/check'
import { pack } from '../src/course'
import { courseOf, terrainOf } from '../src/courses'
import { drive, type Drive } from './drive'

const routeOf = (id: string) => ROUTES.find((r) => r.id === id)!
const judge = ({ data, time }: Pick<Drive, 'data' | 'time'>, route: string, car = 'drover') => check(data, time, terrainOf(route), VEHICLES.find((v) => v.id === car)!, routeOf(route))

const LOOP = 'morning-loop'
let loop: World
let honest: Drive
beforeAll(async () => {
  await initPhysics()
  loop = generateWorld(routeOf(LOOP))
  honest = drive(loop, 'drover', 1.1)
})

/** A made-up recording along straight lines from control to control. */
const invent = (w: World, speed: number, high = 0): Drive => {
  const stops = [w.start, ...w.controls]
  const places: number[] = []
  let left = 0
  let v = 0
  stops.slice(1).forEach((b, i) => {
    const a = stops[i]
    // Without a trail the race ends as soon as you are near enough.
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    const end = length - (w.cfg.wild && b === stops.at(-1) ? b.width / 2 : 0)
    let s = left
    for (; s < end; s += v / 10) {
      v = Math.min(speed, v + 0.3)
      const x = a.x + ((b.x - a.x) * s) / length
      const z = a.z + ((b.z - a.z) * s) / length
      const h = Math.atan2(b.x - a.x, b.z - a.z) / 2
      places.push(x * METRE, (heightAt(w.heights, x, z) + high) * METRE, z * METRE, 0, Math.sin(h) * UNIT, 0, Math.cos(h) * UNIT, 0)
    }
    left = s - length
  })
  const data = Int16Array.from(places, Math.round)
  return { data, time: Math.round((data.length / SIZE - 1) * 12 + 6) / 120, ghost: '' }
}

describe('an honest drive', () => {
  it('is fine', () => expect(judge(honest, LOOP)).toBeNull())

  it('is fine after a reset and a wreck', () => {
    let asked = false
    let hit = false
    const messy = drive(loop, 'kestrel', 1, {}, (car, race) => {
      if (!asked && race.time > 25) {
        asked = true
        race.reset()
      }
      if (!hit && race.time > 60) {
        hit = true
        car.damage = 100
      }
    })
    expect(judge(messy, LOOP, 'kestrel')).toBeNull()
  })

  it.each([['whiteout', 'original'], ['blizzard', 'meridian']])('is fine on %s with the %s', (id, car) => {
    expect(judge(drive(generateWorld(routeOf(id)), car, 1), id, car)).toBeNull()
  })
})

describe('a cheat is recognised', () => {
  it('with a stronger engine', () => {
    const { power } = VEHICLES.find((v) => v.id === 'drover')!
    expect(judge(drive(loop, 'drover', 1.2, { power: power * 1.6 }), LOOP)).toMatch(/power/)
  })
  it('with tyres that hold too well', () => {
    const { trail, forest, wood } = SURFACES.dry
    const before = [trail, forest, wood].map((s) => s.grip)
    for (const s of [trail, forest, wood]) s.grip *= 1.8
    const run = drive(loop, 'kestrel', 3)
    ;[trail, forest, wood].forEach((s, i) => (s.grip = before[i]))
    expect(judge(run, LOOP, 'kestrel')).toMatch(/held on/)
  })
  it('that drives through trees', () => {
    const w = generateWorld(routeOf('deep-woods'))
    expect(judge(invent(w, 9), 'deep-woods')).toMatch(/held on|trees/)
    // Even when the corners are allowed.
    const terrain = terrainOf('deep-woods')
    const { data } = invent(w, 9)
    let through = 0
    for (let i = 1; i < data.length / SIZE; i++) if (!terrain.clear(data[(i - 1) * SIZE] / METRE, data[(i - 1) * SIZE + 2] / METRE, data[i * SIZE] / METRE, data[i * SIZE + 2] / METRE, 0.3)) through++
    expect(through).toBeGreaterThan(5)
  })
  it('that flies or digs', () => {
    const at = (metres: number) => judge({ ...honest, data: honest.data.map((v, i) => (i % SIZE === 1 ? v + metres * METRE : v)) }, LOOP)
    expect(at(9)).toMatch(/off the ground/)
    expect(at(-9)).toMatch(/off the ground/)
  })
  it('that says it was faster', () => {
    expect(judge({ ...honest, time: honest.time - 10 }, LOOP)).toMatch(/does not match/)
    expect(judge({ ...honest, time: honest.time - 0.0123 }, LOOP)).toMatch(/impossible/)
    expect(judge({ ...honest, time: 20 }, LOOP)).toMatch(/impossible/)
  })
  it('that leaves out one in every four places', () => {
    const data = honest.data.filter((_, i) => Math.floor(i / SIZE) % 4)
    expect(judge({ data, time: Math.round((data.length / SIZE - 1) * 12 + 6) / 120 }, LOOP)).not.toBeNull()
  })
  it('that skips a part or stops early', () => {
    const n = honest.data.length / SIZE
    const cut = (from: number, to: number) => {
      const data = honest.data.filter((_, i) => i / SIZE < from || i / SIZE >= to)
      return judge({ data, time: Math.round((data.length / SIZE - 1) * 12 + 6) / 120 }, LOOP)
    }
    expect(cut(300, 420)).toMatch(/jump/)
    expect(cut(n - 100, n)).toMatch(/only \d+ controls/)
    expect(cut(0, 60)).toMatch(/from the start/)
  })
  it('on another route', () => expect(judge(honest, 'drizzle-loop')).not.toBeNull())
  it('that is nonsense', () => {
    expect(judge({ data: new Int16Array(0), time: 100 }, LOOP)).toMatch(/too short/)
    expect(judge({ data: new Int16Array(1001 * SIZE), time: 100 }, LOOP)).not.toBeNull()
    expect(judge({ ...honest, time: NaN }, LOOP)).toMatch(/impossible/)
  })
})

describe('what the server knows of the routes', () => {
  it.each([LOOP, 'whiteout'])('is up to date for %s', (id) => {
    const w = generateWorld(routeOf(id))
    expect(pack(w, STRIDE, F, (x, z) => heightAt(w.heights, x, z)), 'run `npm run courses`').toEqual(courseOf(id))
  })
  it('is there for every route', () => {
    for (const r of ROUTES) expect(courseOf(r.id).gates).toHaveLength(r.controls + 2)
  })
  it('puts trees and hills where they are', () => {
    const t = terrainOf(LOOP)
    for (let i = 0; i < loop.trees.length; i += STRIDE * 97) {
      const [x, z, radius] = [loop.trees[i + F.x], loop.trees[i + F.z], loop.trees[i + F.radius]]
      expect(t.clear(x + radius + 0.8, z, x + radius + 0.8, z, 0.85)).toBe(false)
      // Also when you come past it, from any side.
      expect(t.clear(x - 9, z + radius + 0.2, x + 9, z + radius + 0.2, 0.3)).toBe(false)
      expect(t.clear(x + radius + 0.2, z + 9, x + radius + 0.2, z - 9, 0.3)).toBe(false)
      expect(Math.abs(t.height(x, z) - heightAt(loop.heights, x, z))).toBeLessThan(5)
    }
  })
})
